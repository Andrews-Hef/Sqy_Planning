import { Controller, Get, Injectable, Module, Query } from '@nestjs/common'
import { APP_INTERCEPTOR } from '@nestjs/core'
import type { JournalEntry, JournalPage, JournalType } from '@rassemble/shared'
import { Type } from 'class-transformer'
import { IsDateString, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator'
import { Roles } from '../auth/decorators'
import type { Prisma } from '../generated/prisma/client'
import { snapshot } from '../common/snapshot'
import { PrismaService } from '../prisma/prisma.service'
import { JournalInterceptor } from './journal.interceptor'

const PAGE_SIZE = 50
const MAX_ID = 2_147_483_647
/** `author` value for every account that no longer exists. */
const DELETED = 'deleted'

export class JournalQueryDto {
  @IsOptional() @Type(() => Number) @IsInt({ message: 'Curseur invalide.' }) @Min(1, { message: 'Curseur invalide.' }) @Max(MAX_ID, { message: 'Curseur invalide.' }) cursor?: number
  @IsOptional() @IsString() @MaxLength(100) type?: string
  @IsOptional() @IsString() @MaxLength(64) author?: string
  @IsOptional() @IsDateString({ strict: true }, { message: 'Date de début invalide.' }) from?: string
  @IsOptional() @IsDateString({ strict: true }, { message: 'Date de fin invalide.' }) to?: string
}

@Injectable()
export class JournalService {
  constructor(private readonly prisma: PrismaService) {}

  async list({ cursor, type, author, from, to }: JournalQueryDto): Promise<JournalPage> {
    const where: Prisma.JournalEntryWhereInput = {
      type,
      id: cursor ? { lt: cursor } : undefined,
      createdAt: { gte: from && new Date(from), lt: to && new Date(to) },
      authorId: author === DELETED ? { notIn: await this.accountIds() } : author,
    }
    // One more than a page, to know whether another one follows.
    const rows = await this.prisma.journalEntry.findMany({ where, orderBy: { id: 'desc' }, take: PAGE_SIZE + 1 })
    const page = rows.slice(0, PAGE_SIZE)
    const names = await this.authorNames(page.flatMap((row) => row.authorId ?? []))
    const entries = page.map(
      (row): JournalEntry => ({
        id: row.id,
        at: row.createdAt.toISOString(),
        action: row.action,
        type: row.type as JournalType,
        ...(row.objectId && { objectId: row.objectId }),
        ...(row.authorId && { author: { id: row.authorId, name: names.get(row.authorId) } }),
      }),
    )
    return { entries, ...(rows.length > PAGE_SIZE && { nextCursor: page[page.length - 1].id }) }
  }

  private async accountIds() {
    return (await this.prisma.user.findMany({ select: { id: true } })).map((u) => u.id)
  }

  /** Read when the journal is shown, never stored in it. A deleted account has no name. */
  private async authorNames(ids: string[]) {
    const users = await snapshot(this.prisma, (tx) =>
      tx.user.findMany({
        where: { id: { in: [...new Set(ids)] } },
        select: { id: true, person: { select: { firstName: true, lastName: true } } },
      }),
    )
    return new Map(users.map((u) => [u.id, `${u.person.firstName} ${u.person.lastName}`]))
  }
}

/** Read-only: no route changes or deletes a line. */
@Roles('admin')
@Controller('journal')
export class JournalController {
  constructor(private readonly service: JournalService) {}

  @Get()
  list(@Query() query: JournalQueryDto) {
    return this.service.list(query)
  }
}

@Module({
  controllers: [JournalController],
  providers: [JournalService, { provide: APP_INTERCEPTOR, useClass: JournalInterceptor }],
})
export class JournalModule {}
