import { Controller, Get, Header, Injectable, NotFoundException, Param } from '@nestjs/common'
import type { AuthUser } from '@rassemble/shared'
import { CurrentUser, Roles } from '../auth/decorators'
import { snapshot } from '../common/snapshot'
import { PrismaService } from '../prisma/prisma.service'
import { JOURNAL_SELECT, PERSONAL_DATA_SELECT, personalData } from './personal-data'

@Injectable()
export class PersonalDataService {
  constructor(private readonly prisma: PrismaService) {}

  async load(personId: string, audience: 'admin' | 'self', accountId?: string) {
    const person = await snapshot(this.prisma, (tx) => tx.person.findUnique({ where: { id: personId }, select: PERSONAL_DATA_SELECT }))
    if (!person || (audience === 'self' && (!accountId || person.user?.id !== accountId))) throw new NotFoundException('Personne introuvable')
    const journal = person.user ? await this.prisma.journalEntry.findMany({ where: { authorId: person.user.id }, select: JOURNAL_SELECT, orderBy: { id: 'asc' } }) : []
    const data = personalData(person, journal, audience)
    // The administrative export of a fiche cannot be used to read its owner's private correspondence.
    if (audience !== 'self' || !person.user) return data
    const requests = await this.prisma.departmentRequest.findMany({
      where: { authorId: person.user.id },
      orderBy: { createdAt: 'asc' },
      select: {
        title: true, circuitName: true, eventDate: true, createdAt: true,
        parts: { orderBy: { position: 'asc' }, select: { departmentName: true, questions: true, answers: true, state: true, history: true } },
      },
    })
    return {
      ...data,
      demandesAuxDepartements: requests.map((r) => ({
        titre: r.title, circuit: r.circuitName, envoyeeLe: r.createdAt.toISOString(), dateSouhaitee: r.eventDate?.toISOString().slice(0, 10),
        volets: r.parts.map((p) => ({
          departement: p.departmentName, questions: p.questions, reponses: p.answers, etat: p.state, historique: p.history,
        })),
      })),
    }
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
    return this.service.load(user.personId, 'self', user.id)
  }
}
