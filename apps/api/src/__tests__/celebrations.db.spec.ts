/**
 * Catégorie d'un type de célébration, service en famille et liens d'un chant, contre une vraie base et par les routes.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run celebrations.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { BootstrapData, DayMoment, MergePreview, Plan, PlanProposal, ServicePreference, ServiceType, Song } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { PrismaService } from '../prisma/prisma.service'
import { YEAR } from './future'
import { startApi, type Who } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const KEEP = { firstName: 'kept', lastName: 'kept', gender: 'kept', email: 'kept', phone: 'kept', address: 'kept', city: 'kept', birthdate: 'kept', status: 'kept', joinedAt: 'kept', tags: 'kept', notes: 'kept' }

describe.skipIf(!url)('célébrations et chants, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let prisma: PrismaService
  let ids: typeof api.ids
  let type: ServiceType
  let teamId: string
  const call = <T = unknown>(who: Who, method: string, path: string, body?: unknown) => api.call<T>(who, method, path, body)
  const bootstrap = (who: Who) => call<BootstrapData>(who, 'GET', '/bootstrap')
  const volunteer = async (firstName: string) => {
    const id = await api.newPerson(firstName)
    await prisma.person.update({ where: { id }, data: { tags: [RUN] } })
    return id
  }
  const plan = async (date: string) => (await call<Plan>('admin', 'POST', '/plans', { serviceTypeId: type.id, title: `${RUN} plan`, date })).data
  const propose = async (planId: string) => (await call<PlanProposal>('admin', 'GET', `/plans/${planId}/proposal`)).data.lines
  const wish = (who: Who, personId: string, withHousehold = true) => call<ServicePreference>(who, 'PUT', `/service-preferences/${personId}`, { serviceTypeIds: [], withHousehold })

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    ;({ prisma, ids } = api)
    type = (await call<ServiceType>('admin', 'POST', '/service-types', { name: `${RUN} soirée de prière`, defaultTime: '19:30' })).data
    teamId = (await call<{ id: string }>('admin', 'POST', '/teams', { name: RUN, tag: RUN, positions: ['Accueil'], serviceTypeIds: [type.id] })).data.id
  })
  afterAll(async () => {
    await prisma.plan.deleteMany({ where: { title: { startsWith: RUN } } })
    await prisma.song.deleteMany({ where: { title: { startsWith: RUN } } })
    await prisma.team.deleteMany({ where: { name: RUN } })
    await prisma.serviceType.deleteMany({ where: { name: { startsWith: RUN } } })
    await prisma.household.deleteMany({ where: { name: RUN } })
    await api.stop()
  })

  it('un type est « culte » sans choix, quel que soit son nom ; seul un admin change sa catégorie, et un membre la reçoit', async () => {
    expect(type.category).toBe('culte')
    expect((await call('member', 'PATCH', `/service-types/${type.id}`, { category: 'priere' })).status).toBe(403)
    expect((await call('admin', 'PATCH', `/service-types/${type.id}`, { category: 'concert' })).status).toBe(400)
    expect((await call('admin', 'PATCH', `/service-types/${type.id}`, { category: null })).status).toBe(400)
    expect((await call<ServiceType>('admin', 'PATCH', `/service-types/${type.id}`, { category: 'priere' })).data.category).toBe('priere')
    // Another field alone leaves it as it is.
    expect((await call<ServiceType>('admin', 'PATCH', `/service-types/${type.id}`, { defaultTime: '20:00' })).data.category).toBe('priere')
    expect((await bootstrap('member')).data.serviceTypes.find((t) => t.id === type.id)?.category).toBe('priere')
  })

  it('servir en famille : proposé avant les autres le jour où le foyer sert, sans que le membre sache rien du foyer', async () => {
    const other = await volunteer('Autre')
    const relative = await api.newPerson('PROCHE-DU-FOYER')
    await prisma.person.update({ where: { id: ids.member }, data: { tags: [RUN] } })
    expect((await call('admin', 'POST', '/households', { name: RUN, members: [{ personId: ids.member, role: 'adulte' }, { personId: relative, role: 'adulte' }] })).status).toBe(201)

    // The other volunteer never served; the member did last month.
    const past = await plan(`${YEAR}-05-05T08:00:00Z`)
    await call('admin', 'POST', `/plans/${past.id}/assignments`, { personId: ids.member, teamId, position: 'Accueil' })
    const target = await plan(`${YEAR}-06-02T08:00:00Z`)
    expect(await propose(target.id)).toMatchObject([{ personId: other }])

    const saved = await wish('member', ids.member)
    expect([saved.status, saved.data]).toEqual([200, { personId: ids.member, serviceTypeIds: [], moments: [], withHousehold: true }])
    expect((await wish('member', other)).status).toBe(403)
    expect(await propose(target.id)).toMatchObject([{ personId: other }])

    // The relative serves in the evening of the same day at the church, on another plan.
    const evening = await plan(`${YEAR}-06-02T21:30:00Z`)
    const nextDay = await plan(`${YEAR}-06-02T22:30:00Z`)
    await call('admin', 'POST', `/plans/${nextDay.id}/assignments`, { personId: relative, teamId, position: 'Accueil' })
    expect(await propose(target.id)).toMatchObject([{ personId: other }])
    const answered = (await call<Plan>('admin', 'POST', `/plans/${evening.id}/assignments`, { personId: relative, teamId, position: 'Accueil' })).data
    expect(await propose(target.id)).toMatchObject([{ personId: ids.member, withHousehold: 'serving' }])
    expect(await propose(target.id)).toEqual(await propose(target.id))

    // A refusal does not count.
    await prisma.assignment.updateMany({ where: { planId: answered.id }, data: { status: 'declined' } })
    expect(await propose(target.id)).toMatchObject([{ personId: other }])

    const seen = await bootstrap('member')
    expect(seen.data.households).toBeUndefined()
    expect(seen.data.servicePreferences).toEqual([saved.data])
    expect(saved.text).not.toContain('FOYER')
    expect((await call('member', 'GET', `/plans/${target.id}/proposal`)).status).toBe(403)
    expect((await call('member', 'GET', '/me/data')).text).toContain('"servirEnFamille":true')
  })

  it('moments préférés : proposé après les autres, jamais écarté, et jamais effacé par une ancienne page', async () => {
    const path = `/service-preferences/${ids.member}`
    const save = (who: Who, body: object) => call<ServicePreference>(who, 'PUT', path, { serviceTypeIds: [], ...body })
    const saved = async () => prisma.servicePreference.findUnique({ where: { personId: ids.member } })
    await prisma.person.updateMany({ where: { lastName: RUN }, data: { tags: [] } })
    await prisma.person.update({ where: { id: ids.member }, data: { tags: [RUN] } })

    expect((await save('member', { moments: ['evening', 'morning'] })).data).toEqual({ personId: ids.member, serviceTypeIds: [], moments: ['morning', 'evening'], withHousehold: false })
    // A page opened before the field existed does not send it.
    expect((await save('member', { maxPerMonth: 9 })).data.moments).toEqual(['morning', 'evening'])
    expect((await save('member', {})).data).toMatchObject({ moments: ['morning', 'evening'] })
    expect((await bootstrap('member')).data.servicePreferences).toMatchObject([{ personId: ids.member, moments: ['morning', 'evening'] }])
    expect((await bootstrap('admin')).data.servicePreferences).toContainEqual(expect.objectContaining({ personId: ids.member, moments: ['morning', 'evening'] }))
    expect((await call('member', 'GET', '/me/data')).text).toContain('"momentsPreferes":["matin","soir"]')

    // Refused: nothing changes.
    for (const moments of [null, ['nuit'], [null], ['morning', 'morning']]) expect((await save('member', { moments })).status).toBe(400)
    const other = await volunteer('Moment')
    expect((await call('member', 'PUT', `/service-preferences/${other}`, { serviceTypeIds: [], moments: ['morning'] })).status).toBe(403)
    expect(await saved()).toMatchObject({ moments: ['morning', 'evening'] })

    // 11:59, 12:00 and 18:00 at the church, in summer.
    const days: [string, DayMoment, string][] = [[`${YEAR}-08-04T09:59:00Z`, 'morning', ids.member], [`${YEAR}-08-11T10:00:00Z`, 'afternoon', other], [`${YEAR}-08-18T16:00:00Z`, 'evening', ids.member]]
    // The other served last: without any wish, the member would come first each time.
    const before = await plan(`${YEAR}-07-21T08:00:00Z`)
    await call('admin', 'POST', `/plans/${before.id}/assignments`, { personId: other, teamId, position: 'Accueil' })
    for (const [date, moment, expected] of days) {
      const target = await plan(date)
      expect(target.moment).toBe(moment)
      expect(await propose(target.id), date).toMatchObject([{ personId: expected, prefersOtherMoments: false }])
    }

    // Someone in charge of the planning gets the same suggestion and sees the wish, without changing it.
    const helper = await api.newPerson('Planning')
    const token = await api.signIn(helper, 'member')
    const role = await prisma.accessRole.create({ data: { name: RUN, permissions: ['planning'], users: { connect: { personId: helper } } } })
    const afternoon = await plan(`${YEAR}-09-01T13:00:00Z`)
    expect((await api.callAs<PlanProposal>(token, 'GET', `/plans/${afternoon.id}/proposal`)).data.lines).toMatchObject([{ personId: other, prefersOtherMoments: false }])
    expect((await api.callAs<BootstrapData>(token, 'GET', '/bootstrap')).data.servicePreferences).toContainEqual(expect.objectContaining({ personId: ids.member, moments: ['morning', 'evening'] }))
    expect((await api.callAs(token, 'PUT', path, { serviceTypeIds: [], moments: [] })).status).toBe(403)
    await prisma.accessRole.delete({ where: { id: role.id } })

    // Alone in the team, they are suggested all the same, and the line can be saved.
    await prisma.person.update({ where: { id: other }, data: { tags: [] } })
    const alone = await plan(`${YEAR}-08-25T12:00:00Z`)
    const lines = await propose(alone.id)
    expect(lines).toMatchObject([{ personId: ids.member, prefersOtherMoments: true }])
    expect((await call('admin', 'POST', `/plans/${alone.id}/proposal`, { assignments: [{ personId: ids.member, teamId, position: 'Accueil' }] })).status).toBe(201)

    // A plan moved to another time changes its moment.
    expect((await call<Plan>('admin', 'PATCH', `/plans/${before.id}`, { date: `${YEAR}-07-21T18:00:00Z` })).data.moment).toBe('evening')

    // Nothing wished any more: no row left.
    expect((await save('admin', { moments: [] })).data).toEqual({ personId: ids.member, serviceTypeIds: [], moments: [], withHousehold: false })
    expect(await saved()).toBeNull()
  })

  it('la fusion de deux fiches garde les souhaits', async () => {
    const [kept, absorbed] = [await api.newPerson('gardée'), await api.newPerson('absorbée')]
    await call('admin', 'PUT', `/service-preferences/${kept}`, { serviceTypeIds: [], maxPerMonth: 3, moments: ['evening'] })
    await call('admin', 'PUT', `/service-preferences/${absorbed}`, { serviceTypeIds: [], moments: ['morning'], withHousehold: true })
    expect((await call<MergePreview>('admin', 'GET', `/people/${kept}/merge/${absorbed}`)).text).toContain('servir en famille')
    expect((await call('admin', 'POST', `/people/${kept}/merge`, { absorbedId: absorbed, choices: KEEP })).status).toBeLessThan(300)
    expect(await prisma.servicePreference.findUnique({ where: { personId: kept } })).toMatchObject({ maxPerMonth: 3, moments: ['morning', 'evening'], withHousehold: true })
  })

  it('liens d’un chant : dans l’ordre, à part du lien principal, reçus par un membre seulement s’il sert', async () => {
    const links = [{ label: 'Vidéo', url: 'https://exemple.fr/v' }, { label: 'Partition', url: 'http://exemple.fr/p' }]
    const created = await call<Song>('admin', 'POST', '/songs', { title: `${RUN} chant`, link: 'https://exemple.fr/principal', links, sections: [{ type: 'refrain', text: 'Paroles inventées' }] })
    expect([created.status, created.data.link, created.data.links]).toEqual([201, 'https://exemple.fr/principal', links])
    const path = `/songs/${created.data.id}`

    const reversed = [...links].reverse()
    expect((await call<Song>('admin', 'PATCH', path, { links: reversed })).data).toMatchObject({ link: 'https://exemple.fr/principal', links: reversed })
    expect((await call<Song>('admin', 'PATCH', path, { title: `${RUN} chant 2` })).data.links).toEqual(reversed)
    const refused = await call('admin', 'PATCH', path, { links: [...links, { label: 'Piège', url: 'javascript:alert(1)' }] })
    expect([refused.status, refused.text]).toEqual([400, expect.stringContaining('« Piège »')])
    expect((await call('admin', 'PATCH', path, { links: Array(11).fill(links[0]) })).status).toBe(400)
    expect((await call('member', 'PATCH', path, { links })).status).toBe(403)

    const service = await plan(`${YEAR}-07-07T08:00:00Z`)
    await call('admin', 'POST', `/plans/${service.id}/items`, { kind: 'song', title: 'Chant', durationMin: 5, songId: created.data.id })
    const mine = async () => (await bootstrap('member')).data.songs.find((s) => s.id === created.data.id)
    expect(await mine()).toBeUndefined()
    await call('admin', 'POST', `/plans/${service.id}/assignments`, { personId: ids.member, teamId, position: 'Accueil' })
    expect(await mine()).toMatchObject({ links: reversed, sections: [] })
  })
})
