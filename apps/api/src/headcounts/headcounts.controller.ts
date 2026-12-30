import { Body, ConflictException, Controller, Delete, Get, Header, HttpCode, Injectable, Module, NotFoundException, Param, Post, Put } from '@nestjs/common'
import type { AuthUser } from '@rassemble/shared'
import { IsInt, IsObject, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator'
import { CurrentUser, Delegate, Roles } from '../auth/decorators'
import { Clearable } from '../common/clearable'
import { lockRow } from '../common/locks'
import { toHeadcount } from '../common/mappers'
import { createOnce, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { headcountColumns, headcountsCsv, headcountTarget, type HeadcountLine, type HeadcountTarget } from './rules'

const MAX_PEOPLE = 100_000

export class HeadcountValuesDto {
  @IsInt() @Min(0) @Max(MAX_PEOPLE) total: number
  /** Null or absent: not counted. */
  @Clearable() @IsInt() @Min(0) @Max(MAX_PEOPLE) adults?: number | null
  @Clearable() @IsInt() @Min(0) @Max(MAX_PEOPLE) children?: number | null
}

export class CreateHeadcountDto extends HeadcountValuesDto {
  @IsOptional() @IsUUID() id?: string
  /** Exactly one of the two. */
  @IsOptional() @IsString() eventId?: string
  @IsOptional() @IsString() planId?: string
}

export class UpdateHeadcountDto extends HeadcountValuesDto {
  /** What the three numbers were when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

/** Number of people present, without names. Never mixed with the check-ins (CheckIn), which name people. */
@Injectable()
export class HeadcountsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(user: AuthUser, dto: CreateHeadcountDto) {
    const target = headcountTarget(dto)
    const columns = headcountColumns(dto)
    const create = async (tx: Prisma.TransactionClient) => {
      const start = await this.lockedStart(tx, target)
      if (!start) throw new NotFoundException('eventId' in target ? 'Événement introuvable' : 'Plan introuvable')
      if (start > new Date()) throw new ConflictException('Impossible de compter les présents avant le début.')
      return toHeadcount(await tx.headcount.create({ data: { id: dto.id, ...target, ...columns } }))
    }
    try {
      return await createOnce(this.prisma, { user, kind: 'headcount', request: dto }, create, async (tx, id) => {
        const row = await tx.headcount.findUnique({ where: { id } })
        return row && toHeadcount(row)
      })
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('Un comptage existe déjà pour cette date : modifiez-le.')
      }
      throw err
    }
  }

  /** Start of what is counted. Its row stays locked so that its date cannot change meanwhile (see checkCountedDate). */
  private async lockedStart(tx: Prisma.TransactionClient, target: HeadcountTarget): Promise<Date | undefined> {
    if ('eventId' in target) {
      await tx.$queryRaw`SELECT "id" FROM "events" WHERE "id" = ${target.eventId} FOR UPDATE`
      return (await tx.calendarEvent.findUnique({ where: { id: target.eventId }, select: { start: true } }))?.start
    }
    await tx.$queryRaw`SELECT "id" FROM "plans" WHERE "id" = ${target.planId} FOR UPDATE`
    return (await tx.plan.findUnique({ where: { id: target.planId }, select: { date: true } }))?.date
  }

  /** Replaces the three numbers: a detail left out is cleared. */
  async update(id: string, dto: UpdateHeadcountDto) {
    const data = headcountColumns(dto)
    return this.prisma.$transaction(async (tx) => {
      await lockRow(tx, 'headcounts', id)
      const current = await tx.headcount.findUnique({ where: { id } })
      if (!current) throw new NotFoundException('Comptage introuvable')
      if (checkPrevious({ ...data, previous: dto.previous }, toHeadcount(current))) return replayed(toHeadcount(current))
      return toHeadcount(await tx.headcount.update({ where: { id }, data }))
    })
  }

  async remove(id: string) {
    const { count } = await this.prisma.headcount.deleteMany({ where: { id } })
    if (!count) throw new NotFoundException('Comptage introuvable')
  }

  async exportCsv(): Promise<string> {
    const rows = await this.prisma.headcount.findMany({ include: { event: { select: { title: true, start: true } }, plan: { select: { title: true, date: true } } } })
    return headcountsCsv(
      rows.flatMap(({ event, plan, ...values }): HeadcountLine[] => {
        if (event) return [{ ...values, kind: 'event', title: event.title, start: event.start }]
        return plan ? [{ ...values, kind: 'plan', title: plan.title, start: plan.date }] : []
      }),
    )
  }
}

@Roles('admin')
@Delegate('attendance')
@Controller('headcounts')
export class HeadcountsController {
  constructor(private readonly service: HeadcountsService) {}

  @Get('export')
  @Header('content-type', 'text/csv; charset=utf-8')
  @Header('cache-control', 'no-store')
  exportCsv() {
    return this.service.exportCsv()
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateHeadcountDto) {
    return this.service.create(user, dto)
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: UpdateHeadcountDto) {
    return this.service.update(id, dto)
  }

  @Delete(':id') @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.service.remove(id)
  }
}

@Module({ controllers: [HeadcountsController], providers: [HeadcountsService] })
export class HeadcountsModule {}
