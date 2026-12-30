/**
 * Suivis de parcours finis et anciennes annonces, lus à la demande. Contre une vraie base : /bootstrap et l'historique
 * réunis rendent exactement ce que /bootstrap envoyait en entier avant, à ceux-là seuls qui le recevaient.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run bootstrap-lists.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { BootstrapData, HistoryData, Permission } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { today } from '../calendar/rules'
import { FOLLOW_UP_INCLUDE, toAnnouncement, toFollowUp } from '../common/mappers'
import { plansSince } from '../services/rules'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const DAY = 24 * 3_600_000

describe.skipIf(!url)('suivis finis et anciennes annonces, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  const who: Record<string, { token: string; personId: string }> = {}
  const pathways = [randomUUID(), randomUUID()]
  const get = <T>(name: string, path: string) => api.callAs<T>(who[name].token, 'GET', path)
  const load = async (name: string) => (await get<BootstrapData>(name, '/bootstrap')).data
  const read = async (name: string, path: string) => {
    const { status, data } = await get<HistoryData>(name, path)
    expect(status, `${name} ${path}`).toBe(200)
    return data
  }
  const sent = <T>(value: T) => JSON.parse(JSON.stringify(value)) as T
  /** Two lists put together, one row per id; the rows given by both must be the same. */
  const together = <T extends { id: string }>(...lists: T[][]) => {
    const all = new Map<string, T>()
    for (const row of lists.flat()) {
      if (all.has(row.id)) expect(row).toEqual(all.get(row.id))
      all.set(row.id, row)
    }
    return [...all.values()].sort((a, b) => a.id.localeCompare(b.id))
  }
  const allFollowUps = async () => together(sent((await api.prisma.pathwayFollowUp.findMany({ include: FOLLOW_UP_INCLUDE })).map(toFollowUp)))
  const allAnnouncements = async () => together(sent((await api.prisma.announcement.findMany()).map(toAnnouncement)))
  const titles = (rows: { title: string }[]) => rows.filter((a) => a.title.startsWith(RUN)).map((a) => a.title.slice(RUN.length + 1)).sort()

  async function account(name: string, permissions: Permission[] = [], role: 'admin' | 'member' = 'member') {
    const personId = await api.newPerson(name)
    const token = await api.signIn(personId, role)
    if (permissions.length) await api.prisma.accessRole.create({ data: { name: `${RUN} ${name}`, permissions, users: { connect: { personId } } } })
    who[name] = { token, personId }
  }

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    await account('admin', [], 'admin')
    await account('membre')
    await account('pathways', ['pathways'])
    await account('announcements', ['announcements'])
    await account('autres droits', ['songs', 'teams', 'planning', 'attendance', 'people', 'stats', 'forms', 'events'])

    for (const [n, id] of pathways.entries()) {
      const step = { id: randomUUID(), name: 'Étape', position: 0 }
      await api.prisma.pathway.create({ data: { id, name: `${RUN} ${n}`, steps: { create: step } } })
      const at = new Date('2021-03-01T10:00:00Z')
      for (const personId of [who.membre.personId, who.admin.personId]) {
        const events = { create: { kind: 'entered' as const, stepId: step.id, at } }
        for (const outcome of ['completed', 'stopped'] as const) await api.prisma.pathwayFollowUp.create({ data: { pathwayId: id, personId, stepId: step.id, enteredAt: at, active: null, outcome, endedAt: at, events } })
        await api.prisma.pathwayFollowUp.create({ data: { pathwayId: id, personId, stepId: step.id, enteredAt: at, events } })
      }
    }

    const since = new Date(plansSince()).getTime()
    const announcement = (title: string, end: number, more: { status?: 'pending' | 'accepted' | 'rejected'; authorId?: string; start?: number } = {}) => {
      const { start = end, status = 'accepted', authorId } = more
      return { title: `${RUN} ${title}`, body: 'x', contact: 'x', channels: ['portail' as const], startDate: new Date(start), endDate: new Date(end), status, authorId, rejectionReason: status === 'rejected' ? 'Motif' : '' }
    }
    await api.prisma.announcement.createMany({ data: [
      announcement('ancienne', since - DAY),
      announcement('à la limite', since),
      announcement('refusée ancienne', since - 300 * DAY, { status: 'rejected' }),
      announcement('refusée récente', since + DAY, { status: 'rejected' }),
      announcement('en attente ancienne', since - 300 * DAY, { status: 'pending' }),
      announcement('du jour', new Date(today()).getTime()),
      announcement('à venir', new Date(today()).getTime() + 30 * DAY),
      { ...announcement('à venir ailleurs', new Date(today()).getTime() + 30 * DAY), channels: ['culte' as const] },
      announcement('ancienne du membre', since - 300 * DAY, { status: 'rejected', authorId: who.membre.personId }),
      announcement('ancienne du délégué', since - 300 * DAY, { authorId: who.announcements.personId }),
    ] })
  })

  afterAll(async () => {
    await api.prisma.pathway.deleteMany({ where: { id: { in: pathways } } })
    await api.prisma.announcement.deleteMany({ where: { title: { startsWith: RUN } } })
    await api.prisma.accessRole.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.stop()
  })

  it('suivis : ceux en cours au démarrage ; avec les pages des parcours, tous, comme avant', async () => {
    const all = await allFollowUps()
    const every = (await api.prisma.pathway.findMany({ select: { id: true } })).map((p) => p.id)
    for (const name of ['admin', 'pathways']) {
      const { pathwayFollowUps = [] } = await load(name)
      expect(together(pathwayFollowUps), name).toEqual(all.filter((f) => !f.outcome))
      const pages = []
      for (const id of every) {
        const page = (await read(name, `/history/pathways/${id}`)).pathwayFollowUps!
        expect(page.every((f) => f.pathwayId === id)).toBe(true)
        pages.push(page)
      }
      expect(together(pathwayFollowUps, ...pages), name).toEqual(all)
    }
    expect(all.filter((f) => f.pathwayId === pathways[0])).toHaveLength(6)
  })

  it('suivis : la page d’une fiche les a tous, pour un admin', async () => {
    const { personId } = who.membre
    expect(together((await read('admin', `/history/people/${personId}`)).pathwayFollowUps!)).toEqual((await allFollowUps()).filter((f) => f.personId === personId))
    for (const name of ['membre', 'pathways', 'announcements', 'autres droits']) expect((await get(name, `/history/people/${personId}`)).status, name).toBe(403)
  })

  it('terminer puis reprendre un suivi change les deux lectures', async () => {
    const { id } = await api.prisma.pathwayFollowUp.findFirstOrThrow({ where: { pathwayId: pathways[1], personId: who.membre.personId, active: true } })
    const both = async () => [(await load('pathways')).pathwayFollowUps, (await read('pathways', `/history/pathways/${pathways[1]}`)).pathwayFollowUps].map((list) => list!.find((f) => f.id === id)?.outcome ?? list!.some((f) => f.id === id))
    expect((await api.callAs(who.pathways.token, 'POST', `/pathway-follow-ups/${id}/end`, { outcome: 'stopped' })).status).toBe(200)
    expect(await both()).toEqual([false, 'stopped'])
    expect((await api.callAs(who.pathways.token, 'POST', `/pathway-follow-ups/${id}/resume`)).status).toBe(200)
    expect(await both()).toEqual([true, true])
  })

  it('annonces : à traiter, récentes et les siennes au démarrage ; avec la page Annonces, toutes, comme avant', async () => {
    const all = await allAnnouncements()
    const recent = ['du jour', 'en attente ancienne', 'refusée récente', 'à la limite', 'à venir', 'à venir ailleurs']
    for (const [name, own] of [['admin', []], ['announcements', ['ancienne du délégué']]] as const) {
      const { announcements } = await load(name)
      expect(titles(announcements), name).toEqual([...recent, ...own].sort())
      const page = (await read(name, '/history/announcements')).announcements
      expect(together(page), name).toEqual(all)
      expect(together(announcements, page), name).toEqual(all)
    }
  })

  it('les autres : en cours et à venir au démarrage, les passées à la demande, sans le contact ni la relecture', async () => {
    for (const [name, own] of [['membre', ['ancienne du membre']], ['pathways', []], ['autres droits', []]] as const) {
      const { announcements } = await load(name)
      expect(titles(announcements), name).toEqual([...own, 'du jour', 'à venir'].sort())
      for (const a of announcements.filter((x) => x.authorId !== who[name].personId)) expect(a, name).not.toHaveProperty('rejectionReason')
      const all = (await read(name, '/history/announcements')).announcements!
      expect(titles(all), name).toEqual([...own, 'ancienne', 'ancienne du délégué', 'du jour', 'à la limite', 'à venir'].sort())
      for (const a of all.filter((x) => x.authorId !== who[name].personId)) expect([a.status, a.authorId, a.rejectionReason], name).toEqual(['accepted', undefined, undefined])
      const contact = (title: string) => all.find((a) => a.title === `${RUN} ${title}`)!.contact
      expect([contact('ancienne'), contact('du jour')], name).toEqual(['', 'x'])
    }
    for (const name of ['membre', 'announcements', 'autres droits']) {
      expect(await load(name), name).not.toHaveProperty('pathwayFollowUps')
      expect((await get(name, `/history/pathways/${pathways[0]}`)).status, name).toBe(403)
    }
  })

  it('un parcours inconnu donne une liste vide', async () => {
    expect(await read('pathways', `/history/pathways/${randomUUID()}`)).toEqual({ pathwayFollowUps: [] })
  })
})
