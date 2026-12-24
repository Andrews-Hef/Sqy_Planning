import { Controller, Get, Header, Injectable, NotFoundException, Param } from '@nestjs/common'
import type { AuthUser } from '@rassemble/shared'
import { CurrentUser, Roles } from '../auth/decorators'
import { snapshot } from '../common/snapshot'
import { PrismaService } from '../prisma/prisma.service'
import { JOURNAL_SELECT, PERSONAL_DATA_SELECT, personalData } from './personal-data'

@Injectable()
export class PersonalDataService {
  constructor(private readonly prisma: PrismaService) {}

  async load(personId: string, audience: 'admin' | 'self') {
    const person = await snapshot(this.prisma, (tx) => tx.person.findUnique({ where: { id: personId }, select: PERSONAL_DATA_SELECT }))
    if (!person) throw new NotFoundException('Personne introuvable')
    const journal = person.user ? await this.prisma.journalEntry.findMany({ where: { authorId: person.user.id }, select: JOURNAL_SELECT, orderBy: { id: 'asc' } }) : []
    return personalData(person, journal, audience)
  }
}

@Controller()
export class PersonalDataController {
  constructor(private readonly service: PersonalDataService) {}

  @Roles('admin')
  @Get('people/:id/data')
  @Header('cache-control', 'no-store')
  forPerson(@Param('id') id: string) {
    return this.service.load(id, 'admin')
  }

  /** Anyone signed in, for themselves: the person comes from the session, never from the request. */
  @Get('me/data')
  @Header('cache-control', 'no-store')
  mine(@CurrentUser() user: AuthUser) {
    return this.service.load(user.personId, 'self')
  }
}
