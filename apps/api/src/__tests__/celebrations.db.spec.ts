/**
 * Catégorie d'un type de célébration, service en famille et liens d'un chant, contre une vraie base et par les routes.
 * Ignoré sans TEST_DATABASE_URL (la CI n'a pas de base). La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run celebrations.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { BootstrapData, MergePreview, Plan, PlanProposal, ServicePreference, ServiceType, Song } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { PrismaService } from '../prisma/prisma.service'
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
    const past = await plan('2030-05-05T08:00:00Z')
    await call('admin', 'POST', `/plans/${past.id}/assignments`, { personId: ids.member, teamId, position: 'Accueil' })
    const target = await plan('2030-06-02T08:00:00Z')
    expect(await propose(target.id)).toMatchObject([{ personId: other }])

    const saved = await wish('member', ids.member)
    expect([saved.status, saved.data]).toEqual([200, { personId: ids.member, serviceTypeIds: [], withHousehold: true }])
    expect((await wish('member', other)).status).toBe(403)
    expect(await propose(target.id)).toMatchObject([{ personId: other }])

    // The relative serves in the evening of the same day at the church, on another plan.
    const evening = await plan('2030-06-02T21:30:00Z')
    const nextDay = await plan('2030-06-02T22:30:00Z')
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

  it('la fusion de deux fiches garde le souhait', async () => {
    const [kept, absorbed] = [await api.newPerson('gardée'), await api.newPerson('absorbée')]
    await call('admin', 'PUT', `/service-preferences/${kept}`, { serviceTypeIds: [], maxPerMonth: 3 })
    await wish('admin', absorbed)
    expect((await call<MergePreview>('admin', 'GET', `/people/${kept}/merge/${absorbed}`)).text).toContain('servir en famille')
    expect((await call('admin', 'POST', `/people/${kept}/merge`, { absorbedId: absorbed, choices: KEEP })).status).toBeLessThan(300)
    expect(await prisma.servicePreference.findUnique({ where: { personId: kept } })).toMatchObject({ maxPerMonth: 3, withHousehold: true })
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

    const service = await plan('2030-07-07T08:00:00Z')
    await call('admin', 'POST', `/plans/${service.id}/items`, { kind: 'song', title: 'Chant', durationMin: 5, songId: created.data.id })
    const mine = async () => (await bootstrap('member')).data.songs.find((s) => s.id === created.data.id)
    expect(await mine()).toBeUndefined()
    await call('admin', 'POST', `/plans/${service.id}/assignments`, { personId: ids.member, teamId, position: 'Accueil' })
    expect(await mine()).toMatchObject({ links: reversed, sections: [] })
  })
})
