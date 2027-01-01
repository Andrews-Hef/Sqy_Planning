import { Controller, Get, Header, Injectable, NotFoundException, Param } from '@nestjs/common'
import type { AuthUser } from '@rassemble/shared'
import { can, CurrentUser, Roles } from '../auth/decorators'
import { snapshot } from '../common/snapshot'
import { PrismaService } from '../prisma/prisma.service'
import { JOURNAL_SELECT, PERSONAL_DATA_SELECT, personalData, requestData, REQUESTS_SELECT, requestsHidden } from './personal-data'

@Injectable()
export class PersonalDataService {
  constructor(private readonly prisma: PrismaService) {}

  /** `user`: who asks. */
  async load(personId: string, audience: 'admin' | 'self', user: AuthUser) {
    return snapshot(this.prisma, async (tx) => {
      const person = await tx.person.findUnique({ where: { id: personId }, select: PERSONAL_DATA_SELECT })
      if (!person || (audience === 'self' && person.user?.id !== user.id)) throw new NotFoundException('Personne introuvable')
      const authorId = person.user?.id
      const journal = authorId ? await tx.journalEntry.findMany({ where: { authorId }, select: JOURNAL_SELECT, orderBy: { id: 'asc' } }) : []
      const data = personalData(person, journal, audience, { seesDonations: audience === 'self' || can(user, 'giving'), seesPastoral: can(user, 'pastoral') && personId !== user.personId })
      // The administrative export of a fiche cannot be used to read its owner's private correspondence: only that there is some.
      if (audience === 'admin') return { ...data, demandesAuxDepartements: requestsHidden(authorId ? await tx.departmentRequest.count({ where: { authorId } }) : 0) }
      const requests = await tx.departmentRequest.findMany({ where: { authorId }, orderBy: { createdAt: 'asc' }, select: REQUESTS_SELECT })
      return { ...data, demandesAuxDepartements: requests.map(requestData) }
    })
  }
}

@Controller()
export class PersonalDataController {
  constructor(private readonly service: PersonalDataService) {}

  @Roles('admin')
  @Get('people/:id/data')
  @Header('cache-control', 'no-store')
  forPerson(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.load(id, 'admin', user)
  }

  /** Anyone signed in, for themselves: the person comes from the session, never from the request. */
  @Get('me/data')
  @Header('cache-control', 'no-store')
  mine(@CurrentUser() user: AuthUser) {
    return this.service.load(user.personId, 'self', user)
  }
}
