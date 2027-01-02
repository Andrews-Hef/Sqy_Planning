import { randomUUID } from 'node:crypto'
import { BadRequestException, Body, Controller, Get, Header, HttpCode, Injectable, InternalServerErrorException, Logger, Post } from '@nestjs/common'
import { OmitType } from '@nestjs/swagger'
import type { AuthUser, EventImportPreview, ImportResult } from '@rassemble/shared'
import { IsArray, IsBase64, IsInt, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator'
import { CurrentUser, Delegate, Roles } from '../auth/decorators'
import { holdChoices } from '../common/locks'
import { createOnce, idWithin } from '../common/once'
import type { Prisma } from '../generated/prisma/client'
import { listChoices } from '../list-choices/choices'
import { CsvError } from '../people/csv'
import { MAX_BYTES, readFile, TOO_BIG, type ReadFile } from '../people/import'
import { PrismaService } from '../prisma/prisma.service'
import { analyzeEvents, eventNotices, eventTemplate } from './event-import'

export class ImportEventsDto {
  /** Id of this import: sent again after a lost answer, it creates nothing more. */
  @IsOptional() @IsUUID() id?: string
  /** The CSV file, base64-encoded (1 MB at most once decoded). */
  @IsString() @IsBase64(undefined, { message: 'Fichier illisible.' }) @MaxLength(Math.ceil(MAX_BYTES / 3) * 4, { message: TOO_BIG }) file: string
  /** Line numbers of probable duplicates to create anyway. */
  @IsOptional() @IsArray() @IsInt({ each: true }) includeDuplicates?: number[]
}

export class PreviewEventsDto extends OmitType(ImportEventsDto, ['id', 'includeDuplicates'] as const) {}

/** Lock held while an import checks duplicates then writes, so two imports can't cross (people: …001, songs: …002). */
const IMPORT_LOCK = 4_742_003

type Tx = Prisma.TransactionClient

@Injectable()
export class EventImportService {
  private readonly logger = new Logger(EventImportService.name)

  constructor(private readonly prisma: PrismaService) {}

  /** Runs `read` on the file. Its mistakes are the admin's to correct. */
  private reading<T>(read: () => T): T {
    try {
      return read()
    } catch (err) {
      if (err instanceof CsvError) throw new BadRequestException(err.message)
      throw err
    }
  }

  private async analyze(tx: Tx, file: ReadFile) {
    const existing = await tx.calendarEvent.findMany({ select: { title: true, start: true } })
    const categories = await listChoices(tx, 'eventCategories')
    return this.reading(() => analyzeEvents(file, existing, categories, new Date()))
  }

  async preview(dto: PreviewEventsDto): Promise<EventImportPreview> {
    const file = this.reading(() => readFile(dto.file))
    const notices = [...file.notices, ...this.reading(() => eventNotices(file))]
    const rows = await this.analyze(this.prisma, file)
    return { notices, rows: rows.map(({ data: _data, ...row }) => row) }
  }

  /**
   * Revalidates everything, then creates the events in one transaction: all or nothing.
   * Probable duplicates are skipped unless listed in includeDuplicates; an existing event is never modified.
   * Books no room and opens no sign-up.
   */
  import(user: AuthUser, dto: ImportEventsDto): Promise<ImportResult> {
    const file = this.reading(() => readFile(dto.file))
    const include = new Set(dto.includeDuplicates ?? [])
    const importId = dto.id ?? randomUUID()

    return createOnce<ImportResult, ImportEventsDto>(
      this.prisma,
      { user, kind: 'event', request: dto },
      async (tx) => {
        await holdChoices(tx, 'eventCategories')
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${IMPORT_LOCK})`
        const rows = await this.analyze(tx, file)
        const errors = rows.filter((r) => r.status === 'error')
        if (errors.length) {
          const lines = `${errors.slice(0, 10).map((r) => r.line).join(', ')}${errors.length > 10 ? '…' : ''}`
          throw new BadRequestException(`${errors.length > 1 ? `${errors.length} lignes en erreur (lignes ${lines})` : `1 ligne en erreur (ligne ${lines})`} : aucun événement n’a été créé.`)
        }
        const toCreate = rows.filter((r) => r.status === 'ready' || include.has(r.line))
        if (!toCreate.length) throw new BadRequestException('Aucun événement à créer : toutes les lignes sont des doublons probables.')
        try {
          await tx.calendarEvent.createMany({ data: toCreate.map(({ line, data }) => ({ ...data!, id: idWithin(importId, line), checkInEnabled: true })) })
        } catch (err) {
          // Prisma messages can quote the values: log only the error code.
          this.logger.error(`Import des événements refusé par la base (${(err as { code?: string }).code ?? (err as Error).name})`)
          throw new InternalServerErrorException('L’import a échoué : aucun événement n’a été créé.')
        }
        return { created: toCreate.length, skippedDuplicates: rows.length - toCreate.length }
      },
      async (tx) => {
        const created = await tx.calendarEvent.count({ where: { id: { in: file.lines.map((line) => idWithin(importId, line)) } } })
        return created ? { created, skippedDuplicates: file.rows.length - created } : null
      },
    )
  }
}

@Roles('admin')
@Delegate('events')
@Controller('events/import')
export class EventImportController {
  constructor(private readonly service: EventImportService) {}

  /** The titles an import recognises. */
  @Get('template')
  @Header('content-type', 'text/csv; charset=utf-8')
  template() {
    return eventTemplate()
  }

  /** Read-only: what would be created, with errors and probable duplicates. */
  @Post('preview')
  @HttpCode(200)
  preview(@Body() dto: PreviewEventsDto) {
    return this.service.preview(dto)
  }

  @Post()
  importEvents(@CurrentUser() user: AuthUser, @Body() dto: ImportEventsDto) {
    return this.service.import(user, dto)
  }
}
