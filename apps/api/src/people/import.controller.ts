import { randomUUID } from 'node:crypto'
import { BadRequestException, Body, ConflictException, Controller, Get, Header, HttpCode, HttpException, Injectable, InternalServerErrorException, Logger, Post, Query } from '@nestjs/common'
import type { AuthUser, ImportMapping, ImportPreview, ImportResult } from '@rassemble/shared'
import { IsArray, IsBase64, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator'
import { CurrentUser, Roles } from '../auth/decorators'
import { today } from '../calendar/rules'
import { holdChoices, holdFields } from '../common/locks'
import { toPerson } from '../common/mappers'
import { createOnce, idWithin } from '../common/once'
import { snapshot } from '../common/snapshot'
import type { Prisma } from '../generated/prisma/client'
import { listChoices } from '../list-choices/choices'
import { PrismaService } from '../prisma/prisma.service'
import { CsvError, toCsv } from './csv'
import { customColumns, importTargets } from './custom-fields'
import { createCustomValues, listFields, loadCustomData } from './custom-values'
import { FIELDS, FIELD_LABEL, MAX_BYTES, TOO_BIG, analyzeImport, columnCount, columnNotices, mappingErrors, peopleCsv, readFile, suggestMapping, type CustomTarget, type ExistingPerson, type ReadFile } from './import'
import { exportedHouseholds, householdsOf, joinHouseholds } from './import-households'
import { PersonListsService } from './lists.controller'

export class ImportDto {
  /** Id of this import: sent again after a lost answer, it creates nothing more. Unused by the preview. */
  @IsOptional() @IsUUID() id?: string
  /** The CSV or Excel file, base64-encoded (1 MB at most once decoded). */
  @IsString() @IsBase64(undefined, { message: 'Fichier illisible.' }) @MaxLength(Math.ceil(MAX_BYTES / 3) * 4, { message: TOO_BIG }) file: string
  @IsOptional() @IsObject() mapping?: ImportMapping
  @IsOptional() @IsIn(['F', 'M']) defaultGender?: 'F' | 'M'
  @IsOptional() @IsArray() @IsInt({ each: true }) includeDuplicates?: number[]
  @IsOptional() @IsBoolean() keepDoubtful?: boolean
  @IsOptional() @IsBoolean() completePhones?: boolean
  /** Checked by joinHouseholds. */
  @IsOptional() @IsObject() households?: Record<string, string | null>
}

export class ExportQueryDto {
  /** Id of a saved list: only its fiches. */
  @IsOptional() @IsString() list?: string
}

/** Lock held while an import checks duplicates then writes, so two imports can't cross. */
const IMPORT_LOCK = 4_742_001

type Tx = Prisma.TransactionClient

const FIELD_DELETED = 'Un champ personnalisé associé à une colonne n’existe plus. Rien n’a été enregistré : choisissez de nouveau le fichier.'

@Injectable()
export class PeopleImportService {
  private readonly logger = new Logger(PeopleImportService.name)

  constructor(private readonly prisma: PrismaService) {}

  /** Parse the file. Never logs or echoes its content: errors only give line numbers. */
  private read(file: string): ReadFile {
    try {
      return readFile(file)
    } catch (err) {
      if (err instanceof CsvError) throw new BadRequestException(err.message)
      throw err
    }
  }

  private existing(tx: Tx): Promise<ExistingPerson[]> {
    return tx.person.findMany({ select: { id: true, firstName: true, lastName: true, email: true } })
  }

  /** Errors in the mapping. Refused at once when it names a custom field deleted meanwhile: its column would be lost unnoticed. */
  private mappingErrors(file: ReadFile, mapping: ImportMapping, custom: CustomTarget[]): string[] {
    const known = new Set<string>(custom.map((c) => c.key))
    if (Object.entries(mapping).some(([key, index]) => key.startsWith('custom:') && index !== null && !known.has(key))) throw new ConflictException(FIELD_DELETED)
    return mappingErrors(mapping, columnCount(file), custom)
  }

  async preview(dto: ImportDto): Promise<ImportPreview> {
    const file = this.read(dto.file)
    const custom = importTargets(await listFields(this.prisma))
    const mapping = dto.mapping ?? suggestMapping(file.headers, custom)
    const problems = this.mappingErrors(file, mapping, custom).filter((e) => !e.startsWith('Associez'))
    if (problems.length) throw new BadRequestException(problems.join(' '))
    const ready = mapping.firstName != null && mapping.lastName != null
    const rows = ready ? analyzeImport(file, mapping, await this.existing(this.prisma), { today: today(), statuses: await listChoices(this.prisma, 'statuses'), defaultGender: dto.defaultGender, custom, keepDoubtful: dto.keepDoubtful, completePhones: dto.completePhones }) : []
    return {
      encoding: file.encoding,
      delimiter: file.delimiter,
      sheet: file.sheet,
      headers: file.headers,
      mapping,
      notices: [...file.notices, ...columnNotices(file, mapping)],
      rows: rows.map(({ data: _data, custom: _custom, household: _household, doubtful: _doubtful, cutPhone: _cutPhone, ...row }) => row),
      counts: {
        ready: rows.filter((r) => r.status === 'ready').length,
        error: rows.filter((r) => r.status === 'error').length,
        duplicate: rows.filter((r) => r.status === 'duplicate').length,
        doubtful: rows.filter((r) => r.doubtful).length,
        cutPhones: rows.filter((r) => r.cutPhone).length,
      },
      households: await householdsOf(this.prisma, rows),
    }
  }

  /**
   * Revalidates everything, then creates the fiches in one transaction: all or nothing.
   * Creates no account and sends no invitation. Probable duplicates are skipped unless
   * listed in includeDuplicates; an existing fiche is never modified, a custom field or a choice never created.
   */
  async import(user: AuthUser, dto: ImportDto): Promise<ImportResult> {
    const file = this.read(dto.file)
    const { mapping } = dto
    if (!mapping) throw new BadRequestException('Indiquez la correspondance des colonnes.')
    const include = new Set(dto.includeDuplicates ?? [])
    const importId = dto.id ?? randomUUID()

    return createOnce<ImportResult, ImportDto>(
      this.prisma,
      { user, kind: 'person', request: dto },
      async (tx) => {
        await holdFields(tx)
        await holdChoices(tx, 'statuses')
        const custom = importTargets(await listFields(tx))
        const problems = this.mappingErrors(file, mapping, custom)
        if (problems.length) throw new BadRequestException(problems.join(' '))
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${IMPORT_LOCK})`
        const rows = analyzeImport(file, mapping, await this.existing(tx), { today: today(), statuses: await listChoices(tx, 'statuses'), defaultGender: dto.defaultGender, custom, keepDoubtful: dto.keepDoubtful, completePhones: dto.completePhones })
        const errors = rows.filter((r) => r.status === 'error')
        if (errors.length) {
          const lines = errors.slice(0, 10).map((r) => r.line).join(', ')
          throw new BadRequestException(`${errors.length} ligne${errors.length > 1 ? 's' : ''} en erreur (ligne${errors.length > 1 ? 's' : ''} ${lines}${errors.length > 10 ? '…' : ''}) : aucune fiche n’a été créée.`)
        }
        const toCreate = rows.filter((r) => r.status === 'ready' || (r.status === 'duplicate' && include.has(r.line))).map((r) => ({ ...r, id: idWithin(importId, r.line) }))
        if (!toCreate.length) throw new BadRequestException('Aucune fiche à créer : toutes les lignes sont des doublons probables.')
        try {
          await tx.person.createMany({
            data: toCreate.map(({ id, data }) => ({ ...data!, id, birthdate: data!.birthdate ? new Date(data!.birthdate) : null, joinedAt: new Date(data!.joinedAt) })),
          })
          await createCustomValues(tx, toCreate.flatMap(({ id: personId, custom = [] }) => custom.map((c) => ({ personId, ...c }))))
          await joinHouseholds(tx, importId, toCreate, dto.households ?? {})
        } catch (err) {
          if (err instanceof HttpException) throw err
          // Prisma messages can quote the values: log only the error code.
          this.logger.error(`Import des fiches refusé par la base (${(err as { code?: string }).code ?? (err as Error).name})`)
          throw new InternalServerErrorException('L’import a échoué : aucune fiche n’a été créée.')
        }
        return { created: toCreate.length, skippedDuplicates: rows.length - toCreate.length }
      },
      async (tx) => {
        const created = await tx.person.count({ where: { id: { in: file.lines.map((line) => idWithin(importId, line)) } } })
        return created ? { created, skippedDuplicates: file.rows.length - created } : null
      },
    )
  }

  /** The titles an import recognises, custom fields included. */
  async template(): Promise<string> {
    return toCsv([[...FIELDS.map((f) => FIELD_LABEL[f]), ...(await listFields(this.prisma)).map((f) => f.name)]])
  }

  async exportCsv(): Promise<string> {
    return snapshot(this.prisma, async (tx) => {
      const people = await tx.person.findMany({ orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }] })
      return peopleCsv(people.map(toPerson), await listChoices(tx, 'statuses'), customColumns(await loadCustomData(tx)), await exportedHouseholds(tx, people.map((p) => p.id)))
    })
  }
}

@Roles('admin')
@Controller('people')
export class PeopleImportController {
  constructor(
    private readonly service: PeopleImportService,
    private readonly lists: PersonListsService,
  ) {}

  @Get('export')
  @Header('content-type', 'text/csv; charset=utf-8')
  @Header('cache-control', 'no-store')
  exportCsv(@Query() { list }: ExportQueryDto) {
    return list === undefined ? this.service.exportCsv() : this.lists.exportCsv(list)
  }

  @Get('import/template')
  @Header('content-type', 'text/csv; charset=utf-8')
  template() {
    return this.service.template()
  }

  /** Read-only: what would be created, with errors and probable duplicates. */
  @Post('import/preview')
  @HttpCode(200)
  preview(@Body() dto: ImportDto) {
    return this.service.preview(dto)
  }

  @Post('import')
  importPeople(@CurrentUser() user: AuthUser, @Body() dto: ImportDto) {
    return this.service.import(user, dto)
  }
}
