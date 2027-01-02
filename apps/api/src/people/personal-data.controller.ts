import { Controller, Get, Header, Injectable, NotFoundException, Param } from '@nestjs/common'
import type { AuthUser } from '@rassemble/shared'
import { can, CurrentUser, Roles } from '../auth/decorators'
import { snapshot } from '../common/snapshot'
import { PrismaService } from '../prisma/prisma.service'
import { JOURNAL_SELECT, PERSONAL_DATA_SELECT, personalData, PRIVATE_REPORT_SELECT, PRIVATE_SELECT, privateData, privateHidden, requestData, REQUESTS_SELECT, requestsHidden } from './personal-data'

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
      // Without the deleted ones, whose text is gone.
      const received = await tx.privateMessage.count({ where: { text: { not: null }, senderId: { not: personId }, conversation: { OR: [{ firstId: personId }, { secondId: personId }] } } })
      const sent = { senderId: personId, text: { not: null } }
      // The administrative export of a fiche cannot be used to read its owner's private correspondence: only that there is some.
      if (audience === 'admin') return { ...data, demandesAuxDepartements: requestsHidden(authorId ? await tx.departmentRequest.count({ where: { authorId } }) : 0), messagesPrives: privateHidden(await tx.privateMessage.count({ where: sent }), received) }
      const requests = await tx.departmentRequest.findMany({ where: { authorId }, orderBy: { createdAt: 'asc' }, select: REQUESTS_SELECT })
      const messages = await tx.privateMessage.findMany({ where: sent, orderBy: { position: 'asc' }, select: PRIVATE_SELECT })
      const reports = await tx.privateMessageReport.findMany({ where: { reporterId: personId }, orderBy: { createdAt: 'asc' }, select: PRIVATE_REPORT_SELECT })
      return { ...data, demandesAuxDepartements: requests.map(requestData), messagesPrives: privateData(personId, messages, received, reports) }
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
