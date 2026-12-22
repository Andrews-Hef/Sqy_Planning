import { BadRequestException, Body, Controller, Get, Header, HttpCode, Injectable, InternalServerErrorException, Logger, Post, Query } from '@nestjs/common'
import type { ImportMapping, ImportPreview, ImportResult } from '@rassemble/shared'
import { IsArray, IsBase64, IsIn, IsInt, IsObject, IsOptional, IsString, MaxLength } from 'class-validator'
import { Roles } from '../auth/decorators'
import { today } from '../calendar/rules'
import { toPerson } from '../common/mappers'
import { PrismaService } from '../prisma/prisma.service'
import { CsvError, toCsv } from './csv'
import { customColumns } from './custom-fields'
import { loadCustomData } from './custom-values'
import { FIELDS, FIELD_LABEL, MAX_BYTES, analyzeImport, mappingErrors, peopleCsv, readFile, suggestMapping, type ExistingPerson, type ReadFile } from './import'
import { PersonListsService } from './lists.controller'

export class ImportDto {
  /** The CSV file, base64-encoded (1 MB at most once decoded). */
  @IsString() @IsBase64(undefined, { message: 'Fichier illisible.' }) @MaxLength(Math.ceil(MAX_BYTES / 3) * 4, { message: 'Le fichier dépasse 1 Mo.' }) file: string
  @IsOptional() @IsObject() mapping?: ImportMapping
  @IsOptional() @IsIn(['F', 'M']) defaultGender?: 'F' | 'M'
  @IsOptional() @IsArray() @IsInt({ each: true }) includeDuplicates?: number[]
}

export class ExportQueryDto {
  /** Id of a saved list: only its fiches. */
  @IsOptional() @IsString() list?: string
}

/** Lock held while an import checks duplicates then writes, so two imports can't cross. */
const IMPORT_LOCK = 4_742_001

/** Minimal Prisma surface used here, so the service can be tested with a fake. */
type Tx = Pick<PrismaService, 'person' | '$executeRaw'>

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

  async preview(dto: ImportDto): Promise<ImportPreview> {
    const file = this.read(dto.file)
    const mapping = dto.mapping ?? suggestMapping(file.headers)
    const columns = Math.max(file.headers.length, ...file.rows.map((r) => r.length))
    const problems = mappingErrors(mapping, columns).filter((e) => !e.startsWith('Associez'))
    if (problems.length) throw new BadRequestException(problems.join(' '))
    const ready = mapping.firstName != null && mapping.lastName != null
    const rows = ready ? analyzeImport(file, mapping, await this.existing(this.prisma), { today: today(), defaultGender: dto.defaultGender }) : []
    return {
      encoding: file.encoding,
      delimiter: file.delimiter,
      headers: file.headers,
      mapping,
      rows: rows.map(({ data: _data, ...row }) => row),
      counts: {
        ready: rows.filter((r) => r.status === 'ready').length,
        error: rows.filter((r) => r.status === 'error').length,
        duplicate: rows.filter((r) => r.status === 'duplicate').length,
      },
    }
  }

  /**
   * Revalidates everything, then creates the fiches in one transaction: all or nothing.
   * Creates no account and sends no invitation. Probable duplicates are skipped unless
   * listed in includeDuplicates; an existing fiche is never modified.
   */
  async import(dto: ImportDto): Promise<ImportResult> {
    const file = this.read(dto.file)
    if (!dto.mapping) throw new BadRequestException('Indiquez la correspondance des colonnes.')
    const columns = Math.max(file.headers.length, ...file.rows.map((r) => r.length))
    const problems = mappingErrors(dto.mapping, columns)
    if (problems.length) throw new BadRequestException(problems.join(' '))
    const include = new Set(dto.includeDuplicates ?? [])

    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${IMPORT_LOCK})`
        const rows = analyzeImport(file, dto.mapping!, await this.existing(tx), { today: today(), defaultGender: dto.defaultGender })
        const errors = rows.filter((r) => r.status === 'error')
        if (errors.length) {
          const lines = errors.slice(0, 10).map((r) => r.line).join(', ')
          throw new BadRequestException(`${errors.length} ligne${errors.length > 1 ? 's' : ''} en erreur (ligne${errors.length > 1 ? 's' : ''} ${lines}${errors.length > 10 ? '…' : ''}) : aucune fiche n’a été créée.`)
        }
        const toCreate = rows.filter((r) => r.status === 'ready' || (r.status === 'duplicate' && include.has(r.line)))
        if (!toCreate.length) throw new BadRequestException('Aucune fiche à créer.')
        try {
          await tx.person.createMany({
            data: toCreate.map(({ data }) => ({ ...data!, birthdate: data!.birthdate ? new Date(data!.birthdate) : null, joinedAt: new Date(data!.joinedAt) })),
          })
        } catch (err) {
          // Prisma messages can quote the values: log only the error code.
          this.logger.error(`Import des fiches refusé par la base (${(err as { code?: string }).code ?? (err as Error).name})`)
          throw new InternalServerErrorException('L’import a échoué : aucune fiche n’a été créée.')
        }
        return { created: toCreate.length, skippedDuplicates: rows.length - toCreate.length }
      },
      { timeout: 30_000 },
    )
  }

  async exportCsv(): Promise<string> {
    const people = await this.prisma.person.findMany({ orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }] })
    return peopleCsv(people.map(toPerson), customColumns(await loadCustomData(this.prisma)))
  }
}

export const TEMPLATE_CSV = toCsv([FIELDS.map((f) => FIELD_LABEL[f])])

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
    return TEMPLATE_CSV
  }

  /** Read-only: what would be created, with errors and probable duplicates. */
  @Post('import/preview')
  @HttpCode(200)
  preview(@Body() dto: ImportDto) {
    return this.service.preview(dto)
  }

  @Post('import')
  importPeople(@Body() dto: ImportDto) {
    return this.service.import(dto)
  }
}
