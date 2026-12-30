import { Controller, Get, HttpCode, NotFoundException, Param, Post } from '@nestjs/common'
import type { InactivePerson } from '@rassemble/shared'
import { Roles } from '../auth/decorators'
import { today } from '../calendar/rules'
import { lockRow } from '../common/locks'
import { replayed } from '../common/once'
import { PrismaService } from '../prisma/prisma.service'
import { INACTIVE_YEARS, inactivePeople, yearsBefore } from './inactive'

/** Fiches to look at again. Deleting one goes through its usual page: nothing is deleted from here. */
@Roles('admin')
@Controller('people')
export class InactivePeopleController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('inactive')
  async list(): Promise<InactivePerson[]> {
    const rows = await inactivePeople(this.prisma, yearsBefore(today(), INACTIVE_YEARS))
    return rows.map(({ id, last }) => ({ personId: id, lastActivity: today(last) }))
  }

  /** The count starts again from today. */
  @Post(':id/keep')
  @HttpCode(200)
  keep(@Param('id') id: string): Promise<{ personId: string }> {
    return this.prisma.$transaction(async (tx) => {
      await lockRow(tx, 'people', id)
      const person = await tx.person.findUnique({ where: { id }, select: { keptSince: true } })
      if (!person) throw new NotFoundException('Personne introuvable')
      const keptSince = new Date(today())
      if (person.keptSince >= keptSince) return replayed({ personId: id })
      await tx.person.update({ where: { id }, data: { keptSince } })
      return { personId: id }
    })
  }
}
