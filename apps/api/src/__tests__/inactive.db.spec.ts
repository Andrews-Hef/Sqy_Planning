/**
 * Fiches sans activité depuis trois ans, contre une vraie base et par les routes : chaque relation d'une fiche compte ou non.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run inactive.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { InactivePerson } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { today } from '../calendar/rules'
import { yearsBefore } from '../people/inactive'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const OLD = new Date('2015-03-04')

describe('trois ans plus tôt', () => {
  it('garde le jour, sauf un 29 février', () => {
    expect(yearsBefore('2026-12-30', 3)).toEqual(new Date('2023-12-30'))
    expect(yearsBefore('2028-02-29', 3)).toEqual(new Date('2025-03-01'))
  })
})

describe.skipIf(!url)('fiches sans activité, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  const list = async () => {
    const res = await api.call<InactivePerson[]>('admin', 'GET', '/people/inactive')
    expect(res.status, res.text).toBe(200)
    return new Map(res.data.map((p) => [p.personId, p.lastActivity]))
  }
  const oldPerson = async (joinedAt = OLD, keptSince = OLD) => {
    const id = await api.newPerson('Ancienne')
    await api.prisma.person.update({ where: { id }, data: { joinedAt, keptSince } })
    return id
  }

  beforeAll(async () => {
    api = await startApi(url!, RUN)
  })
  afterAll(() => api.stop())

  it('la limite est de trois ans jour pour jour, depuis l’arrivée ou la création de la fiche', async () => {
    const limit = yearsBefore(today(), 3)
    const dayBefore = new Date(limit.getTime() - 24 * 3600_000)
    const [old, onLimit, justBefore, recentFiche] = [await oldPerson(), await oldPerson(limit), await oldPerson(dayBefore), await oldPerson(OLD, limit)]
    const found = await list()
    expect(found.get(old)).toBe('2015-03-04')
    expect(found.has(justBefore)).toBe(true)
    expect(found.has(onLimit)).toBe(false)
    expect(found.has(recentFiche)).toBe(false)
    expect(found.has(api.ids.member)).toBe(false)
  })

  it('une activité récente retire la fiche ; une activité ancienne donne la date', async () => {
    const { prisma } = api
    const recent = new Date(Date.now() - 100 * 24 * 3600_000)
    const past = new Date('2018-06-10T10:00:00Z')
    const group = await prisma.group.create({ data: { name: RUN, category: 'maison', description: '' } })
    const events = [await prisma.calendarEvent.create({ data: { title: RUN, category: 'communaute', start: recent, durationMin: 60, location: '' } }), await prisma.calendarEvent.create({ data: { title: RUN, category: 'communaute', start: past, durationMin: 60, location: '' } })]
    const traces: Record<string, (personId: string, at: Date) => Promise<unknown>> = {
      message: (personId, sentAt) => prisma.groupMessage.create({ data: { groupId: group.id, personId, text: 'Bonjour', sentAt } }),
      présence: (personId, date) => prisma.checkIn.create({ data: { personId, eventName: RUN, eventId: events[date === recent ? 0 : 1].id, date } }),
      groupe: (personId, joinedAt) => prisma.groupMember.create({ data: { groupId: group.id, personId, joinedAt } }),
      annonce: (authorId, createdAt) => prisma.announcement.create({ data: { title: RUN, body: 'x', authorId, createdAt, channels: [], startDate: createdAt, endDate: createdAt, contact: '' } }),
    }
    try {
      for (const [name, make] of Object.entries(traces)) {
        const [there, gone] = [await oldPerson(), await oldPerson()]
        await make(there, recent)
        await make(gone, past)
        const found = await list()
        expect(found.has(there), name).toBe(false)
        expect(found.get(gone), name).toBe('2018-06-10')
      }
      // Still in charge of something, or still to be called back.
      const leader = await oldPerson()
      await prisma.group.update({ where: { id: group.id }, data: { leaderId: leader } })
      const followed = await oldPerson()
      await prisma.task.create({ data: { title: RUN, personId: followed } })
      const found = await list()
      expect([leader, followed].filter((id) => found.has(id))).toEqual([])
    } finally {
      await prisma.announcement.deleteMany({ where: { title: RUN } })
      await prisma.task.deleteMany({ where: { title: RUN } })
      await prisma.group.delete({ where: { id: group.id } })
      await prisma.calendarEvent.deleteMany({ where: { title: RUN } })
    }
  })

  it('un don récent compte, mais la date d’un ancien don n’est jamais montrée', async () => {
    const [there, gone] = [await oldPerson(), await oldPerson()]
    const give = (personId: string, date: Date) => api.prisma.donation.create({ data: { personId, date, amount: 10, fund: 'offrandes', method: 'especes' } })
    try {
      await give(there, new Date())
      await give(gone, new Date('2019-01-01'))
      const found = await list()
      expect(found.has(there)).toBe(false)
      expect(found.get(gone)).toBe('2015-03-04')
    } finally {
      await api.prisma.donation.deleteMany({ where: { personId: { in: [there, gone] } } })
    }
  })

  it('une note pastorale récente compte, mais sa date n’est jamais montrée', async () => {
    const [there, gone] = [await oldPerson(), await oldPerson()]
    await api.prisma.pastoralNote.createMany({ data: [{ personId: there, text: 'x' }, { personId: gone, text: 'x', createdAt: new Date('2019-01-01') }] })
    const found = await list()
    expect(found.has(there)).toBe(false)
    expect(found.get(gone)).toBe('2015-03-04')
  })

  it('« Garder » repart pour trois ans ; réservé aux admins', async () => {
    const id = await oldPerson()
    expect((await api.call('member', 'GET', '/people/inactive')).status).toBe(403)
    expect((await api.call('member', 'POST', `/people/${id}/keep`)).status).toBe(403)
    expect((await api.call('admin', 'POST', `/people/${id}/keep`)).status).toBe(200)
    expect((await list()).has(id)).toBe(false)
    expect((await api.call('admin', 'POST', `/people/${randomUUID()}/keep`)).status).toBe(404)
  })
})
