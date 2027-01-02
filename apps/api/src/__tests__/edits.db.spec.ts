/**
 * Deux admins modifient la même chose, contre une vraie base et par les routes (common/previous.ts).
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test change est remis ou effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run edits.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { AccessRole, Allocation, Announcement, BootstrapData, CalendarEvent, CustomField, CustomValue, CustomValueInput, Donation, Form, Group, GroupLink, GroupMeeting, Headcount, Household, ListChoice, OpenPosition, Organization, Pathway, Permission, Person, PersonList, Plan, PlanItem, PublicPageSettings, Resource, ServicePreference, ServiceType, Song, Task, Team } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Organization as OrganizationRow, PublicPage } from '../generated/prisma/client'
import { toCustomValue } from '../people/custom-fields'
import { VALUE_INCLUDE } from '../people/custom-values'
import { YEAR } from './future'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const text = (t: string) => ({ type: 'couplet', text: `Paroles inventées ${t}` })
/** A room booked by the events of this test. */
const ROOM = randomUUID()
const step = (title: string) => ({ kind: 'item', title, durationMin: 5 })

describe.skipIf(!url)('modifications croisées, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let page: PublicPage | null
  let church: OrganizationRow | null
  const gifts: string[] = []
  const send = <T>(method: string, path: string, body?: unknown) => api.call<T>('admin', method, path, body)

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    page = await api.prisma.publicPage.findUnique({ where: { id: 1 } })
    church = await api.prisma.organization.findUnique({ where: { id: 1 } })
    await api.prisma.resource.create({ data: { id: ROOM, name: `${RUN} salle réservée`, kind: 'room' } })
  })
  afterAll(async () => {
    await api.prisma.donation.deleteMany({ where: { id: { in: gifts } } })
    await api.prisma.accessRole.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.prisma.song.deleteMany({ where: { title: { startsWith: RUN } } })
    await api.prisma.announcement.deleteMany({ where: { title: { startsWith: RUN } } })
    await api.prisma.calendarEvent.deleteMany({ where: { title: { startsWith: RUN } } })
    await api.prisma.plan.deleteMany({ where: { title: { startsWith: RUN } } })
    await api.prisma.personList.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.prisma.pathway.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.prisma.form.deleteMany({ where: { title: { startsWith: RUN } } })
    await api.prisma.team.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.prisma.serviceType.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.prisma.groupCategory.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.prisma.customField.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.prisma.task.deleteMany({ where: { title: { startsWith: RUN } } })
    await api.prisma.resource.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.prisma.group.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.prisma.household.deleteMany({ where: { name: { startsWith: RUN } } })
    if (church) await api.prisma.organization.update({ where: { id: 1 }, data: church })
    if (page) await api.prisma.publicPage.update({ where: { id: 1 }, data: { ...page, links: page.links as object[] } })
    else await api.prisma.publicPage.deleteMany()
    await api.stop()
  })

  const SLOTS = [randomUUID(), randomUUID()]
  const slot = (n: 1 | 2, name: string) => ({ id: SLOTS[n - 1], name })
  /** Each case: what is edited, one of its fields and what two admins make of it, and another field changed meanwhile. */
  const cases: [string, () => Promise<{ path: string; opened: object }>, string, unknown, unknown, object][] = [
    ['droits d’un rôle', async () => accessRole(), 'permissions', ['songs', 'teams'], ['planning'], { name: `${RUN} renommé` }],
    ['paroles d’un chant', async () => song(), 'sections', [text('A'), text('B')], [text('A corrigé')], { author: 'Auteur inventé' }],
    ['liens d’un chant', async () => song(), 'links', [{ label: 'Vidéo', url: 'https://exemple.fr/v' }], [{ label: 'Partition', url: 'https://exemple.fr/p' }], { ccli: '123' }],
    ['modèle de déroulé', async () => type(), 'template', [step('Accueil'), step('Prière')], [step('Accueil')], { defaultTime: '18:00' }],
    ['choix d’un champ personnalisé', async () => field(), 'options', [{ name: 'Rouge' }, { name: 'Vert' }], [{ name: 'Rouge' }, { name: 'Bleu' }], { name: `${RUN} renommé` }],
    ['nom d’un choix de liste', async () => choice(), 'name', `${RUN} A`, `${RUN} B`, { color: 'teal' }],
    ['téléphone d’une fiche', async () => person(), 'phone', '00 00 00 00 01', '00 00 00 00 02', { status: 'visiteur' }],
    ['statut d’une fiche', async () => person(), 'status', 'visiteur', 'inactif', { city: 'Lyon' }],
    ['étiquettes d’une fiche', async () => person(), 'tags', [`${RUN} a`], [`${RUN} b`], { notes: 'Suivi inventé' }],
    ['postes d’une équipe', async () => team(), 'positions', ['Chant', 'Basse'], ['Batterie'], { tag: `${RUN} b` }],
    ['nom d’une équipe', async () => team(), 'name', `${RUN} A`, `${RUN} B`, { positions: ['Son'] }],
    ['titre d’un chant', async () => song(), 'title', `${RUN} A`, `${RUN} B`, { ccli: '456' }],
    ['montant d’un don', async () => gift(), 'amount', 12.5, 20, { fund: 'missions' }],
    ['places d’un poste ouvert', async () => seats(), 'seats', 4, 2, {}],
    ['liens de la page publique', async () => publicPage(), 'links', [{ label: RUN, url: 'https://exemple.fr/a' }], [{ label: RUN, url: 'https://exemple.fr/b' }], { schedule: RUN }],
    ['détail d’une tâche', async () => task(), 'details', 'Mot A', 'Mot B', { title: `${RUN} renommée` }],
    ['date limite d’une tâche', async () => task(), 'dueDate', '2027-01-05', '2027-01-06', { details: 'Mot' }],
    ['description d’une salle', async () => room(), 'description', 'Étage 1', 'Étage 2', { capacity: 40 }],
    ['téléphone de l’église', async () => organization(), 'phone', '00 00 00 00 01', '00 00 00 00 02', { city: RUN }],
    ['description d’un groupe', async () => group(), 'description', 'Texte A', 'Texte B', { schedule: 'Le mardi' }],
    ['adresse d’un lien de groupe', async () => groupLink(), 'url', 'https://exemple.fr/a', 'https://exemple.fr/b', { note: 'Note' }],
    ['texte d’une annonce', async () => announcement(), 'body', 'Texte A', 'Texte B', { location: 'Salle' }],
    ['lieux de diffusion d’une annonce', async () => announcement(), 'channels', ['portail', 'site'], ['culte'], { contact: 'Accueil' }],
    ['emplacements d’une répartition', async () => split(), 'slots', [slot(1, 'Bus A')], [slot(2, 'Bus B')], { name: 'Cars' }],
    ['description d’un événement', async () => event(), 'description', 'Texte A', 'Texte B', { location: 'Salle' }],
    ['salles d’un événement', async () => event(), 'bookings', [{ resourceId: ROOM, quantity: 1 }], [], { title: `${RUN} renommé` }],
    ['date d’un culte', async () => plan(), 'date', `${YEAR}-01-12T09:00:00.000Z`, `${YEAR}-01-19T09:00:00.000Z`, { series: 'Série' }],
    ['série d’un culte', async () => plan(), 'series', 'Série A', 'Série B', { title: `${RUN} renommée` }],
    ['note d’une rencontre', async () => meeting(), 'note', 'Mot A', 'Mot B', { location: 'Salle' }],
    ['critères d’une liste', async () => personList(), 'criteria', { status: 'membre', city: 'Lyon' }, { status: 'visiteur' }, { name: `${RUN} renommée` }],
    ['nom d’un parcours', async () => pathway(), 'name', `${RUN} A`, `${RUN} B`, {}],
    ['titre d’un formulaire', async () => form(), 'title', `${RUN} A`, `${RUN} B`, { intro: 'Bonjour' }],
    ['date limite d’un formulaire', async () => form(), 'deadline', `${YEAR}-01-05`, `${YEAR}-01-06`, { title: `${RUN} renommé` }],
  ]
  const announcement = async () => {
    const { data } = await send<Announcement>('POST', '/announcements', { title: `${RUN} annonce`, body: 'Texte', contact: 'Contact', startDate: `${YEAR}-01-01`, endDate: `${YEAR}-01-10`, channels: ['portail'] })
    return { path: `/announcements/${data.id}`, opened: data }
  }
  const event = async (more: object = {}) => {
    const { data } = await send<CalendarEvent>('POST', '/events', { title: `${RUN} événement`, category: 'communaute', start: `${YEAR}-01-05T18:00:00.000Z`, durationMin: 60, checkInEnabled: false, ...more })
    return { path: `/events/${data.id}`, opened: data }
  }
  const split = async () => {
    const { data } = await send<Allocation>('POST', `${(await event()).path}/allocations`, { name: 'Bus', slots: [slot(1, 'Bus 1')] })
    return { path: `/allocations/${data.id}`, opened: data }
  }
  const plan = async () => {
    const { data } = await send<Plan>('POST', '/plans', { title: `${RUN} culte`, serviceTypeId: ((await type()).opened as ServiceType).id, date: `${YEAR}-01-05T09:00:00.000Z` })
    return { path: `/plans/${data.id}`, opened: data }
  }
  const meeting = async () => {
    const { path } = await group()
    const { data } = await send<GroupMeeting[]>('POST', `${path}/meetings`, { date: `${YEAR}-01-06`, startTime: '19:00', endTime: '21:00' })
    return { path: `${path}/meetings/${data[0].id}`, opened: data[0], groupPath: path }
  }
  const personList = async (criteria: object = { status: 'membre' }) => {
    const { data } = await send<PersonList>('POST', '/person-lists', { name: `${RUN} liste`, criteria })
    return { path: `/person-lists/${data.id}`, opened: data }
  }
  const pathway = async () => {
    const { data } = await send<Pathway>('POST', '/pathways', { name: `${RUN} ${randomUUID().slice(0, 8)}`, steps: [{ name: 'Un' }, { name: 'Deux' }] })
    return { path: `/pathways/${data.id}`, opened: data }
  }
  const form = async () => {
    const { data } = await send<Form>('POST', '/forms', { title: `${RUN} formulaire`, questions: [{ title: 'Prénom', type: 'text', required: false }] })
    return { path: `/forms/${data.id}`, opened: data }
  }
  const task = async () => {
    const { data } = await send<Task>('POST', '/tasks', { title: `${RUN} tâche` })
    return { path: `/tasks/${data.id}`, opened: data }
  }
  const room = async () => {
    const { data } = await send<Resource>('POST', '/resources', { name: `${RUN} salle`, kind: 'room' })
    return { path: `/resources/${data.id}`, opened: data }
  }
  const gift = async () => {
    const { data } = await send<Donation>('POST', '/donations', { amount: 10, fund: 'offrandes', method: 'especes', recurring: false })
    gifts.push(data.id)
    return { path: `/donations/${data.id}`, opened: data }
  }
  const organization = async () => ({ path: '/organization', opened: (await send<Organization>('PATCH', '/organization', { phone: '' })).data })
  const group = async () => {
    const { data } = await send<Group>('POST', '/groups', { name: `${RUN} groupe`, category: 'maison' })
    return { path: `/groups/${data.id}`, opened: data }
  }
  const groupLink = async () => {
    const { path } = await group()
    const { data } = await send<GroupLink>('POST', `${path}/links`, { title: `${RUN} lien`, url: 'https://exemple.fr/x' })
    return { path: `${path}/links/${data.id}`, opened: data }
  }
  const accessRole = async () => {
    const { data } = await send<AccessRole>('POST', '/access-roles', { name: `${RUN} louange`, permissions: ['songs'] })
    return { path: `/access-roles/${data.id}`, opened: data }
  }
  const song = async () => {
    const { data } = await send<Song>('POST', '/songs', { title: `${RUN} chant`, sections: [text('A')] })
    return { path: `/songs/${data.id}`, opened: data }
  }
  const type = async () => {
    const { data } = await send<ServiceType>('POST', '/service-types', { name: `${RUN} type`, defaultTime: '10:00', template: [step('Accueil')] })
    return { path: `/service-types/${data.id}`, opened: data }
  }
  const field = async () => {
    const { data } = await send<CustomField>('POST', '/custom-fields', { name: `${RUN} couleur`, type: 'choice', options: [{ name: 'Rouge' }] })
    return { path: `/custom-fields/${data.id}`, opened: data }
  }
  const choice = async () => {
    const { data } = await send<ListChoice>('POST', '/list-choices/groupCategories', { name: `${RUN} ${randomUUID().slice(0, 8)}`, color: 'pink' })
    return { path: `/list-choices/groupCategories/${data.id}`, opened: data }
  }
  const person = async () => {
    const path = `/people/${await api.newPerson()}`
    return { path, opened: (await send<Person>('PATCH', path, {})).data }
  }
  const team = async () => {
    const { data } = await send<Team>('POST', '/teams', { name: `${RUN} équipe`, positions: ['Chant'], serviceTypeIds: [] })
    return { path: `/teams/${data.id}`, opened: data }
  }
  /** A position open to sign-ups, of a team that serves on the type of a plan to come. */
  const seats = async () => {
    const { path, opened } = await plan()
    const { data: serving } = await send<Team>('POST', '/teams', { name: `${RUN} équipe`, positions: ['Chant'], serviceTypeIds: [(opened as Plan).serviceTypeId] })
    const { data } = await send<OpenPosition>('POST', `${path}/open-positions`, { teamId: serving.id, position: 'Chant', seats: 1 })
    return { path: `/open-positions/${data.id}`, opened: data }
  }
  const publicPage = async () => ({ path: '/public-page', opened: (await send<PublicPageSettings>('PATCH', '/public-page', { links: [] })).data })

  it.each(cases)('%s : le second enregistrement est refusé, le premier reste entier', async (_, create, list, first, second, other) => {
    const { path, opened } = await create()
    // An empty field is absent from what the API sends: the form sends null.
    const before = (field: string) => ({ [field]: (opened as Record<string, unknown>)[field] ?? null })
    const previous = before(list)
    const saved = await send<Record<string, unknown>>('PATCH', path, { [list]: first, previous })
    expect(saved.status).toBe(200)

    const late = await send<{ message: string }>('PATCH', path, { [list]: second, previous })
    expect(late).toMatchObject({ status: 409, data: { message: expect.stringContaining('Quelqu’un d’autre') } })

    // The first answer was lost: the same admin sends the same thing again.
    const again = await send<Record<string, unknown>>('PATCH', path, { [list]: first, previous })
    expect(again.status, again.text).toBe(200)
    saved.data = again.data

    // Another field, from the same old screen: both changes are kept.
    const [field = list] = Object.keys(other)
    const merged = await send<Record<string, unknown>>('PATCH', path, { ...other, previous: field === list ? {} : before(field) })
    expect(merged).toMatchObject({ status: 200, data: other })
    expect(merged.data[list]).toEqual(saved.data[list])
    // Opened again, the form can replace the list.
    expect((await send('PATCH', path, { [list]: second, previous: { [list]: saved.data[list] } })).status).toBe(200)
  })

  it('nom d’un foyer : même règle', async () => {
    const { data } = await send<Household>('POST', '/households', { name: `${RUN} foyer`, members: [{ personId: await api.newPerson(), role: 'adulte' }] })
    const rename = (name: string, before: string) => send<{ name: string }>('PATCH', `/households/${data.id}`, { name, previous: { name: before } })
    expect((await rename(`${RUN} foyer A`, data.name)).status).toBe(200)
    expect((await rename(`${RUN} foyer B`, data.name)).status).toBe(409)
    expect((await rename(`${RUN} foyer A`, data.name)).status).toBe(200)
    // Saved without any change.
    expect(await send('PATCH', `/households/${data.id}`, { previous: {} })).toMatchObject({ status: 200, data: { name: `${RUN} foyer A` } })
    expect((await rename('  ', `${RUN} foyer A`)).status).toBe(400)
  })

  it('même champ d’une tâche ou d’une salle au même instant : un seul passe', async () => {
    for (let round = 0; round < 5; round++)
      for (const [create, field] of [[task, 'details'], [room, 'description']] as const) {
        const { path } = await create()
        const answers = await Promise.all(['A', 'B', 'C'].map((text) => send('PATCH', path, { [field]: text, previous: { [field]: '' } })))
        expect(answers.map((a) => a.status).sort()).toEqual([200, 409, 409])
      }
  })

  it('grille d’un arrangement : même règle', async () => {
    const { path, opened } = await song()
    const arrangement = (opened as Song).arrangements[0]
    const edit = (body: object) => send<Song>('PATCH', `${path}/arrangements/${arrangement.id}`, body)
    expect((await edit({ chart: 'Sol Ré', previous: { chart: '' } })).status).toBe(200)
    expect((await edit({ chart: 'La Mi', previous: { chart: '' } })).status).toBe(409)
    const merged = await edit({ tempo: 80, previous: { tempo: null } })
    expect(merged.data.arrangements[0]).toMatchObject({ chart: 'Sol Ré', tempo: 80 })
  })

  it('champ vidé d’une fiche, responsable d’une équipe : même règle', async () => {
    const { path } = await person()
    const edit = (notes: string | null, before: string | null) => send('PATCH', path, { notes, previous: { notes: before } })
    expect((await edit('Suivi A', null)).status).toBe(200)
    expect((await edit('Suivi B', null)).status).toBe(409)
    expect(await edit(null, 'Suivi A')).toMatchObject({ status: 200 })

    const { path: teamPath } = await team()
    const lead = (leaderId: string | null, before: string | null) => send('PATCH', teamPath, { leaderId, previous: { leaderId: before } })
    expect((await lead(api.ids.admin, null)).status).toBe(200)
    expect((await lead(api.ids.member, null)).status).toBe(409)
    expect((await lead(null, api.ids.admin)).status).toBe(200)
  })

  it('équipe ou type supprimés : ce qui part avec eux est annoncé, et le nombre accepté doit être le bon', async () => {
    const { path: positionPath, opened } = await seats()
    const { teamId, planId } = opened as OpenPosition
    const remove = (path: string, loss?: number) => send<{ message: string; loss: number }>('DELETE', `${path}${loss === undefined ? '' : `?confirmedLoss=${loss}`}`)
    expect(await remove(`/teams/${teamId}`)).toMatchObject({ status: 409, data: { loss: 1, message: 'Supprimer cette équipe efface aussi 1 poste ouvert aux inscriptions.' } })
    // Somebody is scheduled between the question and the answer.
    await send('POST', `/plans/${planId}/assignments`, { personId: await api.newPerson(), teamId, position: 'Chant' })
    expect(await remove(`/teams/${teamId}`, 1)).toMatchObject({ status: 409, data: { loss: 2, message: expect.stringContaining('1 affectation, cultes passés compris, et 1 poste ouvert') } })
    expect((await send('PATCH', positionPath, { seats: 2 })).status).toBe(200)
    expect((await remove(`/teams/${teamId}`, 2)).status).toBe(204)

    const { path, opened: preferred } = await type()
    const personId = await api.newPerson()
    await send('PUT', `/service-preferences/${personId}`, { serviceTypeIds: [(preferred as ServiceType).id] })
    expect(await remove(path)).toMatchObject({ status: 409, data: { loss: 1, message: expect.stringContaining('préférences de 1 bénévole') } })
    expect((await remove(path, 1)).status).toBe(204)
    expect((await remove((await type()).path)).status).toBe(204)
    expect((await remove(path)).status).toBe(404)
  })

  it('adresse e-mail d’une fiche : vérifiée quand elle change, une ancienne adresse invalide ne bloque pas le reste', async () => {
    const wrong = { status: 400, data: { message: expect.stringContaining('Adresse e-mail invalide') } }
    const fiche = { firstName: 'Ana', lastName: RUN, gender: 'F', status: 'visiteur', tags: [], joinedAt: '2026-01-01' }
    expect(await send('POST', '/people', { ...fiche, email: 'ana@' })).toMatchObject(wrong)
    expect(await send('POST', '/people', { ...fiche, email: ' Ana@exemple.fr ', phone: 'poste 12, le soir' })).toMatchObject({ status: 201, data: { email: 'Ana@exemple.fr', phone: 'poste 12, le soir' } })
    expect((await send('POST', '/people', { ...fiche, email: '' })).status).toBe(201)

    const id = await api.newPerson()
    await api.prisma.person.update({ where: { id }, data: { email: 'ancienne adresse' } })
    const edit = (body: object) => send<Person>('PATCH', `/people/${id}`, body)
    expect(await edit({ city: 'Lyon', previous: { city: '' } })).toMatchObject({ status: 200, data: { email: 'ancienne adresse', city: 'Lyon' } })
    expect((await edit({ email: 'ancienne adresse', phone: '1' })).status).toBe(200)
    expect(await edit({ email: 'autre', previous: { email: 'ancienne adresse' } })).toMatchObject(wrong)
    expect((await edit({ email: '', previous: { email: 'ancienne adresse' } })).status).toBe(200)
  })

  describe('équipes qui servent sur un type', () => {
    const ids = async (create: () => Promise<{ opened: object }>, n: number) => {
      const made: string[] = []
      while (made.length < n) made.push(((await create()).opened as { id: string }).id)
      return made
    }
    const typesOf = async (id: string) => (await api.prisma.team.findUniqueOrThrow({ where: { id }, include: { serviceTypes: true } })).serviceTypes.map((t) => t.id).sort()

    it('cochés depuis l’équipe : le second enregistrement est refusé, l’ordre ne compte pas', async () => {
      const { path, opened } = await team()
      const [x, y] = await ids(type, 2)
      const edit = (serviceTypeIds: string[], before: string[]) => send<{ message: string }>('PATCH', path, { serviceTypeIds, previous: { serviceTypeIds: before } })
      expect((await edit([x, y], [])).status).toBe(200)
      expect(await edit([y], [])).toMatchObject({ status: 409, data: { message: expect.stringContaining('Quelqu’un d’autre') } })
      expect((await edit([y, x], [])).status).toBe(200)
      expect(await typesOf((opened as Team).id)).toEqual([x, y].sort())
      expect((await edit([x], [y, x])).status).toBe(200)
      expect((await edit([x], [x, y].map(() => 'autre'))).status).toBe(200)
    })

    it('cochées depuis le type : même règle, et le nom changé entre-temps est gardé', async () => {
      const { path, opened } = await type()
      const typeId = (opened as ServiceType).id
      const [a, b] = await ids(team, 2)
      const edit = (teamIds: string[], before: string[]) => send('PATCH', path, { teamIds, previous: { teamIds: before } })
      expect((await edit([a], [])).status).toBe(200)
      expect((await edit([b], [])).status).toBe(409)
      expect(await typesOf(a)).toEqual([typeId])
      expect((await send('PATCH', path, { name: `${RUN} renommé`, previous: { name: (opened as ServiceType).name } })).status).toBe(200)
      expect((await edit([a, b], [a])).status).toBe(200)
      expect(await typesOf(b)).toEqual([typeId])
      // From the team, the same link has changed too.
      expect((await send('PATCH', `/teams/${b}`, { serviceTypeIds: (await ids(type, 1)), previous: { serviceTypeIds: [] } })).status).toBe(409)
      for (const teamIds of [3, [{ a: 1 }], 'x']) expect((await send('PATCH', path, { teamIds: [b], previous: { teamIds } })).status).toBe(409)
    })

    it('au même instant, des deux côtés : un lien accepté n’est jamais effacé', async () => {
      for (let round = 0; round < 8; round++) {
        const { path, opened } = await type()
        const typeId = (opened as ServiceType).id
        const [a, b] = await ids(team, 2)
        const [fromType, fromTeam] = await Promise.all([
          send('PATCH', path, { teamIds: [a], previous: { teamIds: [] } }),
          send('PATCH', `/teams/${b}`, { serviceTypeIds: [typeId], previous: { serviceTypeIds: [] } }),
        ])
        expect(fromTeam.status).toBe(200)
        expect(await typesOf(b)).toEqual([typeId])
        expect(await typesOf(a)).toEqual(fromType.status === 200 ? [typeId] : [])
      }
    })
  })

  /** One value of each type, and what a second admin would put instead. */
  const values: [CustomField['type'], (options: string[]) => [CustomValue, CustomValue]][] = [
    ['text', () => ['Graphiste', 'Cuisinière']],
    ['date', () => ['2026-02-01', '2026-03-01']],
    ['boolean', () => [false, true]],
    ['choice', ([a, b]) => [a, b]],
    ['choices', ([a, b]) => [[a], [a, b].sort()]],
  ]
  const newField = async (type: CustomField['type'] = 'text') =>
    (await send<CustomField>('POST', '/custom-fields', { name: `${RUN} ${randomUUID().slice(0, 8)}`, type, ...(type.startsWith('choice') && { options: [{ name: 'A' }, { name: 'B' }] }) })).data
  /** A fiche, and how to save custom values with it, or anything else. */
  const fiche = async () => {
    const id = await api.newPerson()
    const edit = (customValues: CustomValueInput[], more: object = {}) => send<{ message: string }>('PATCH', `/people/${id}`, { ...more, customValues })
    const held = async () => Object.fromEntries((await api.prisma.customValue.findMany({ where: { personId: id }, include: VALUE_INCLUDE })).map((v) => [v.fieldId, toCustomValue(v)]))
    return { id, edit, held }
  }
  const REFUSED = { status: 409, data: { message: expect.stringContaining('Quelqu’un d’autre') } }

  it.each(values)('champ personnalisé (%s) : rempli, changé ou vidé entre-temps, le second est refusé', async (type, pick) => {
    const { id: fieldId, options } = await newField(type)
    const [first, second] = pick(options.map((o) => o.id))
    const { edit, held } = await fiche()

    // Both opened the form while the field was empty.
    expect((await edit([{ fieldId, value: first, previous: null }])).status).toBe(200)
    expect(await edit([{ fieldId, value: second, previous: null }])).toMatchObject(REFUSED)
    expect(await held()).toEqual({ [fieldId]: first })
    // The first answer was lost: sent again.
    expect((await edit([{ fieldId, value: first, previous: null }])).status).toBe(200)

    // Both opened it with the first value: one changes it, the other empties it.
    expect((await edit([{ fieldId, value: second, previous: first }])).status).toBe(200)
    expect(await edit([{ fieldId, value: null, previous: first }])).toMatchObject(REFUSED)
    expect(await held()).toEqual({ [fieldId]: second })

    // Emptied (twice: a lost answer), then changed from an old screen.
    for (let i = 0; i < 2; i++) expect((await edit([{ fieldId, value: null, previous: second }])).status).toBe(200)
    expect(await edit([{ fieldId, value: first, previous: second }])).toMatchObject(REFUSED)
    expect(await held()).toEqual({})
  })

  it('champs personnalisés : un refus n’enregistre rien d’autre, deux champs différents sont gardés', async () => {
    const [a, b] = [(await newField()).id, (await newField()).id]
    const { id, edit, held } = await fiche()
    expect((await edit([{ fieldId: a, value: 'A1', previous: null }])).status).toBe(200)

    const late = await edit([{ fieldId: b, value: 'B2', previous: null }, { fieldId: a, value: 'A2', previous: null }], { city: 'Ville inventée', previous: { city: '' } })
    expect(late).toMatchObject(REFUSED)
    expect(await held()).toEqual({ [a]: 'A1' })
    expect((await api.prisma.person.findUniqueOrThrow({ where: { id } })).city).toBe('')

    // A refused column of the fiche leaves the values alone too.
    expect(await edit([{ fieldId: b, value: 'B2', previous: null }], { city: 'x', previous: { city: 'autre' } })).toMatchObject(REFUSED)
    expect(await held()).toEqual({ [a]: 'A1' })

    expect((await edit([{ fieldId: b, value: 'B2', previous: null }], { city: 'Ville inventée', previous: { city: '' } })).status).toBe(200)
    expect(await held()).toEqual({ [a]: 'A1', [b]: 'B2' })
    // Without `previous`, the value is replaced.
    expect((await edit([{ fieldId: a, value: 'A3' }])).status).toBe(200)
    expect(await held()).toEqual({ [a]: 'A3', [b]: 'B2' })
  })

  it('champ personnalisé supprimé entre-temps : refusé, et rien d’autre n’est enregistré', async () => {
    const [gone, kept] = [(await newField()).id, (await newField()).id]
    const { id, edit, held } = await fiche()
    expect((await edit([{ fieldId: gone, value: 'x', previous: null }])).status).toBe(200)
    expect((await send('DELETE', `/custom-fields/${gone}`)).status).toBe(204)
    for (const value of ['y', null])
      expect(await edit([{ fieldId: kept, value: 'k', previous: null }, { fieldId: gone, value, previous: 'x' }], { city: 'z' })).toMatchObject({ status: 409, data: { message: expect.stringContaining('supprimé') } })
    expect(await held()).toEqual({})
    expect((await api.prisma.person.findUniqueOrThrow({ where: { id } })).city).toBe('')
  })

  it('même champ personnalisé au même instant : un seul passe', async () => {
    const { id: fieldId } = await newField()
    for (let round = 0; round < 10; round++) {
      const { edit } = await fiche()
      const answers = await Promise.all(['B', 'C', 'D'].map((value) => edit([{ fieldId, value, previous: null }])))
      expect(answers.map((a) => a.status).sort()).toEqual([200, 409, 409])
    }
  })

  it('deux enregistrements au même instant : un seul passe', async () => {
    for (let round = 0; round < 10; round++) {
      const { path } = await song()
      const answers = await Promise.all(['B', 'C', 'D'].map((t) => send('PATCH', path, { sections: [text(t)], previous: { sections: [text('A')] } })))
      expect(answers.map((a) => a.status).sort()).toEqual([200, 409, 409])
    }
  })

  /** Changes one thing from an old screen: `opened` is what it showed. */
  const from = <T>(path: string, opened: object, next: object, method = 'PATCH') =>
    send<T>(method, path, { ...next, previous: Object.fromEntries(Object.keys(next).map((field) => [field, (opened as Record<string, unknown>)[field] ?? null])) })

  it('au même instant, un seul des trois enregistrements passe', async () => {
    const itemOf = async () => {
      const { path } = await plan()
      const item = (await send<Plan>('POST', `${path}/items`, { kind: 'item', title: 'Lecture', durationMin: 5 })).data.items.at(-1)!
      return { path: `${path}/items/${item.id}`, opened: item }
    }
    const cases: [() => Promise<{ path: string; opened: object }>, string][] = [
      [announcement, 'body'], [event, 'description'], [plan, 'series'], [itemOf, 'title'], [meeting, 'note'], [personList, 'name'], [pathway, 'name'], [form, 'title'],
    ]
    for (const [make, field] of cases) {
      for (let round = 0; round < 3; round++) {
        const { path, opened } = await make()
        const answers = await Promise.all([1, 2, 3].map((n) => from(path, opened, { [field]: `${RUN} ${round} ${n}` })))
        expect(answers.map((answer) => answer.status).sort(), path).toEqual([200, 409, 409])
      }
    }
  })

  describe('champs liés : jamais un mélange de deux saisies', () => {
    it('date et heures d’une rencontre : l’autre horaire est refusé, la note passe, les réponses restent', async () => {
      const { path, opened, groupPath } = await meeting()
      const { date, startTime, endTime } = opened
      await send('POST', `${groupPath}/members`, { personIds: [api.ids.admin] })
      expect((await from(path, opened, { date: `${YEAR}-01-07`, startTime, endTime })).status).toBe(200)
      expect(await send('PUT', `${path}/response`, { answer: 'yes' })).toMatchObject({ status: 200, data: { counts: { yes: 1 } } })

      expect(await from(path, opened, { date, startTime: '20:00', endTime: '22:00' })).toMatchObject(REFUSED)
      expect(await from(path, opened, { note: 'Un plat chacun' })).toMatchObject({ status: 200, data: { date: `${YEAR}-01-07`, startTime: '19:00', note: 'Un plat chacun', counts: { yes: 1 } } })
      // The first answer was lost: the day is the same, nobody has to answer again.
      expect(await from(path, opened, { date: `${YEAR}-01-07`, startTime, endTime })).toMatchObject({ status: 200, data: { counts: { yes: 1 } } })
      // A click, not a form.
      for (const cancelled of [true, false]) expect(await send('PATCH', path, { cancelled })).toMatchObject({ status: 200, data: { cancelled } })
    })

    it('trois nombres d’un comptage : tous ou aucun', async () => {
      const { opened: past } = await event({ start: '2026-01-05T18:00:00.000Z' })
      const { data: opened } = await send<Headcount>('POST', '/headcounts', { eventId: (past as CalendarEvent).id, total: 100, adults: 80, children: 20 })
      const path = `/headcounts/${opened.id}`
      const count = (total: number, adults: number | null, children: number | null) => from<Headcount>(path, opened, { total, adults, children }, 'PUT')
      expect((await count(110, 90, 20)).status).toBe(200)
      // Only `children` is new here: with the total of the first one, nothing would add up.
      expect(await count(105, 80, 25)).toMatchObject(REFUSED)
      // The same total, by chance.
      expect(await count(110, 80, 30)).toMatchObject(REFUSED)
      expect(await count(110, 90, 20)).toMatchObject({ status: 200, data: { total: 110, adults: 90, children: 20 } })
      // Without `previous`: replaces, as before. Emptied twice: a lost answer.
      expect((await send('PUT', path, { total: 50 })).status).toBe(200)
      const emptied = { total: 50, adults: 10, children: 40 }
      expect(await from(path, emptied, { total: 50, adults: null, children: null }, 'PUT')).toMatchObject({ status: 200 })
    })

    it('comptage : trois personnes au même instant, un seul passe et ses nombres vont ensemble', async () => {
      const { opened: past } = await event({ start: '2026-01-05T18:00:00.000Z' })
      const { data: opened } = await send<Headcount>('POST', '/headcounts', { eventId: (past as CalendarEvent).id, total: 3, adults: 1, children: 2 })
      const answers = await Promise.all([10, 20, 30].map((n) => from<Headcount>(`/headcounts/${opened.id}`, opened, { total: 2 * n, adults: n, children: n }, 'PUT')))
      expect(answers.map((a) => a.status).sort()).toEqual([200, 409, 409])
      const saved = await api.prisma.headcount.findUniqueOrThrow({ where: { id: opened.id } })
      expect(saved.adults! + saved.children!).toBe(saved.total)
    })

    it('chant et tonalité d’un élément : la tonalité d’un autre chant est refusée', async () => {
      const { path } = await plan()
      const [a, b] = [(await song()).opened as Song, (await song()).opened as Song]
      const { data } = await send<Plan>('POST', `${path}/items`, { kind: 'song', title: a.title, durationMin: 5, songId: a.id })
      const item = data.items.at(-1)!
      const itemPath = `${path}/items/${item.id}`
      const played = { kind: 'song', songId: a.id, arrangementId: null, songKey: null }
      const now = async () => (await send<Plan>('PATCH', itemPath, {})).data.items.find((it) => it.id === item.id)!

      expect((await from(itemPath, item, { ...played, songId: b.id, title: b.title })).status).toBe(200)
      expect(await from(itemPath, item, { ...played, songKey: 'Ré' })).toMatchObject(REFUSED)
      expect(await from(itemPath, item, { ...played, arrangementId: a.arrangements[0].id })).toMatchObject(REFUSED)
      // Something else, and the order meanwhile: all of it is kept.
      expect((await from(itemPath, item, { description: 'Deux fois' })).status).toBe(200)
      expect((await send('POST', `${itemPath}/move`, { direction: -1 })).status).toBe(200)
      expect((await from(itemPath, item, { kind: 'song', durationMin: 7 })).status).toBe(200)
      expect(await now()).toMatchObject<Partial<PlanItem>>({ songId: b.id, description: 'Deux fois', durationMin: 7 })
      expect(await from(itemPath, item, { description: 'Trois fois' })).toMatchObject(REFUSED)
    })
  })

  describe('événement', () => {
    const settings = { capacity: 1, deadline: null, maxPerSignup: 1, question: '' }

    it('des inscriptions entre-temps ne bloquent pas ses réglages, et la liste d’attente suit', async () => {
      const { path, opened } = await event({ registration: settings })
      const people = [await api.newPerson(), await api.newPerson()]
      for (const personId of people) expect((await send('POST', `${path}/registrations`, { personId, seats: 1 })).status).toBe(201)
      // As the API sent them, counts included.
      const more = await from<CalendarEvent>(path, opened, { registration: { ...settings, capacity: 2 } })
      expect(more).toMatchObject({ status: 200, data: { registration: { capacity: 2, confirmedSeats: 2, waitlistSeats: 0 } } })
      expect((await from(path, opened, { registration: { ...settings, capacity: 2 } })).status).toBe(200)
      expect(await from(path, opened, { registration: { ...settings, question: 'Allergies ?' } })).toMatchObject(REFUSED)
      expect(await from(path, opened, { registration: null })).toMatchObject(REFUSED)
      expect(await from(path, opened, { title: `${RUN} fête` })).toMatchObject({ status: 200, data: { registration: { capacity: 2 } } })
    })

    it('salles : leur ordre ne compte pas, et le créneau est vérifié avec celles qui restent', async () => {
      const [a, b] = [((await room()).opened as Resource).id, ((await room()).opened as Resource).id]
      const [first, second] = [{ resourceId: a, quantity: 1 }, { resourceId: b, quantity: 1 }]
      const { path } = await event({ bookings: [first, second] })
      expect((await send('PATCH', path, { bookings: [first], previous: { bookings: [second, first] } })).status).toBe(200)
      expect(await send('PATCH', path, { bookings: [second], previous: { bookings: [first, second] } })).toMatchObject(REFUSED)

      await event({ start: `${YEAR}-01-06T18:00:00.000Z`, bookings: [first] })
      // This screen has not seen that the room `a` stays: moving there is refused for the room, not saved without it.
      const moved = await send<{ message: string }>('PATCH', path, { start: `${YEAR}-01-06T18:00:00.000Z`, durationMin: 60, previous: { start: `${YEAR}-01-05T18:00:00.000Z`, durationMin: 60 } })
      expect(moved.status).toBe(409)
      expect(moved.data.message).not.toContain('Quelqu’un d’autre')
    })

    it('un `previous` mal formé est refusé sans erreur interne', async () => {
      const { path } = await event({ registration: settings })
      for (const previous of [{ bookings: 'x' }, { bookings: [null, 3] }, { registration: 'x' }, { registration: [] }]) expect((await send('PATCH', path, { title: `${RUN} x`, previous })).status).toBe(409)
    })
  })

  it('liste : l’ordre des critères ne compte pas ; la renommer reste possible quand un critère n’existe plus', async () => {
    const { opened: g, path: groupPath } = await group()
    const { path, opened } = await personList({ status: 'membre', groupId: (g as Group).id, age: { min: 5, max: 9 } })
    const { criteria } = opened as PersonList
    const reversed = Object.fromEntries(Object.entries(criteria).reverse())
    expect((await send('PATCH', path, { criteria: { ...criteria, city: 'Lyon' }, previous: { criteria: reversed } })).status).toBe(200)
    expect((await send('DELETE', groupPath)).status).toBe(204)
    expect(await from(path, opened, { name: `${RUN} autre` })).toMatchObject({ status: 200, data: { criteria: { city: 'Lyon' } } })
  })

  it('parcours : étape renommée et parcours renommé sont gardés, la même étape est refusée', async () => {
    const { path, opened } = await pathway()
    const { steps, name } = opened as Pathway
    const renamed = (first: string) => [{ ...steps[0], name: first }, steps[1]]
    expect((await from(path, opened, { steps: renamed('Accueil') })).status).toBe(200)
    expect(await from(path, opened, { name: `${name} b` })).toMatchObject({ status: 200, data: { name: `${name} b`, steps: [{ name: 'Accueil' }, { name: 'Deux' }] } })
    expect(await from(path, opened, { steps: renamed('Bienvenue') })).toMatchObject(REFUSED)
    // Without `previous`: as before.
    expect(await send('PATCH', path, { name, steps: renamed('Bienvenue') })).toMatchObject({ status: 200, data: { name, steps: [{ name: 'Bienvenue' }, { name: 'Deux' }] } })
  })

  it('formulaire : le titre de l’un et les questions de l’autre sont gardés', async () => {
    const { path, opened } = await form()
    const { questions, revision } = opened as Form
    expect((await from(path, opened, { title: `${RUN} autre` })).status).toBe(200)
    const asked = await send<Form>('PATCH', path, { questions: [{ ...questions[0], title: 'Nom' }], revision, previous: {} })
    expect(asked).toMatchObject({ status: 200, data: { title: `${RUN} autre`, questions: [{ title: 'Nom' }] } })
    expect(await from(path, opened, { intro: 'Bonjour' })).toMatchObject({ status: 200, data: { intro: 'Bonjour', questions: [{ title: 'Nom' }] } })
    // An older page sends everything, and replaces the title as before.
    expect(await send('PATCH', path, { title: `${RUN} ancien`, intro: '', deadline: null })).toMatchObject({ status: 200, data: { title: `${RUN} ancien`, intro: '' } })
  })

  describe('préférences d’un bénévole', () => {
    const volunteer = async () => `/service-preferences/${await api.newPerson()}`
    const put = (path: string, body: object) => send<ServicePreference>('PUT', path, body)
    const EMPTY = { maxPerMonth: null, serviceTypeIds: [], moments: [], withHousehold: false }

    it('même champ refusé, champs différents gardés, même la première fois', async () => {
      const path = await volunteer()
      const limit = (maxPerMonth: number | null, before: number | null) => put(path, { maxPerMonth, previous: { maxPerMonth: before } })
      expect((await limit(2, null)).status).toBe(200)
      expect(await limit(4, null)).toMatchObject(REFUSED)
      expect((await limit(2, null)).status).toBe(200)
      for (const next of [{ moments: ['evening'] }, { withHousehold: true }]) expect((await from(path, EMPTY, next, 'PUT')).status).toBe(200)
      expect((await put(path, { previous: {} })).data).toMatchObject({ maxPerMonth: 2, serviceTypeIds: [], moments: ['evening'], withHousehold: true })
      expect((await limit(null, 2)).data).toEqual({ personId: path.split('/').at(-1), serviceTypeIds: [], moments: ['evening'], withHousehold: true })
    })

    it('types et moments : leur ordre ne compte pas', async () => {
      const path = await volunteer()
      const [a, b] = [((await type()).opened as ServiceType).id, ((await type()).opened as ServiceType).id]
      expect((await from(path, EMPTY, { serviceTypeIds: [a, b], moments: ['morning', 'evening'] }, 'PUT')).status).toBe(200)
      for (const ids of [[a, b], [b, a]]) expect((await put(path, { serviceTypeIds: [a, b], previous: { serviceTypeIds: ids } })).status).toBe(200)
      expect(await from(path, EMPTY, { serviceTypeIds: [b] }, 'PUT')).toMatchObject(REFUSED)
      expect(await put(path, { serviceTypeIds: [b], moments: [], previous: { serviceTypeIds: [b, a], moments: ['evening', 'morning'] } })).toMatchObject({ status: 200, data: { serviceTypeIds: [b], moments: [] } })
    })

    it('au même instant, avec ou sans préférences déjà enregistrées : un seul passe', async () => {
      for (let round = 0; round < 10; round++) {
        const path = await volunteer()
        if (round % 2) await put(path, { ...EMPTY, withHousehold: true })
        const answers = await Promise.all([1, 2, 3].map((maxPerMonth) => from(path, EMPTY, { maxPerMonth }, 'PUT')))
        expect(answers.map((a) => a.status).sort()).toEqual([200, 409, 409])
        expect(answers.filter((a) => a.status === 409)).toMatchObject([REFUSED, REFUSED])
      }
    })

    it('sans `previous`, tout est remplacé et les types restent obligatoires ; un `previous` mal formé est refusé', async () => {
      const path = await volunteer()
      expect((await put(path, { maxPerMonth: 3, serviceTypeIds: [], withHousehold: true })).status).toBe(200)
      expect((await put(path, { serviceTypeIds: [] })).data).toMatchObject({ withHousehold: false })
      expect((await put(path, { maxPerMonth: 3 })).status).toBe(400)
      for (const previous of [{ serviceTypeIds: 'x' }, { moments: [null, 3] }, { moments: { a: 1 } }]) expect((await put(path, { maxPerMonth: 5, previous })).status).toBe(409)
    })
  })

  describe('annonce', () => {
    const asMember = async () => {
      const { data } = await api.call<Announcement>('member', 'POST', '/announcements', { title: `${RUN} demande`, body: 'Texte', contact: 'Contact', startDate: `${YEAR}-01-01`, endDate: `${YEAR}-01-10`, channels: ['portail'] })
      return { path: `/announcements/${data.id}`, opened: data }
    }
    const edit = (path: string, body: object) => api.call<{ message: string }>('member', 'PATCH', path, body)

    it('auteur et responsable : même champ refusé, champs différents gardés, accepter ne demande rien', async () => {
      const { path } = await asMember()
      expect((await send('PATCH', path, { body: 'Corrigé', previous: { body: 'Texte' } })).status).toBe(200)
      expect(await edit(path, { body: 'Texte plus long', previous: { body: 'Texte' } })).toMatchObject(REFUSED)
      expect(await edit(path, { location: 'Salle', previous: { location: '' } })).toMatchObject({ status: 200, data: { body: 'Corrigé', location: 'Salle' } })

      // Accepted while somebody corrects it: the correction passes, for the manager only.
      expect(await send('POST', `${path}/review`, { status: 'accepted' })).toMatchObject({ status: 201 })
      expect(await edit(path, { audience: 'Tous', previous: { audience: '' } })).toMatchObject({ status: 409, data: { message: expect.stringContaining('déjà été traitée') } })
      expect(await send('PATCH', path, { audience: 'Tous', previous: { audience: '' } })).toMatchObject({ status: 200, data: { status: 'accepted' } })
    })

    /** What the manager's screen sends: everything it shows. */
    const read = ({ id: _id, authorId: _author, createdAt: _date, ...shown }: Announcement) => ({ eventDate: null, eventTime: null, rejectionReason: null, ...shown })
    const CHANGED = { status: 409, data: { message: expect.stringContaining('a changé depuis que vous l’avez lue') } }

    it.each([{ body: 'Jamais lu' }, { eventDate: `${YEAR}-01-08`, eventTime: '19:00' }, { link: 'https://exemple.fr/autre' }, { channels: ['site'] }])('changée par son auteur depuis sa lecture (%o) : ni acceptée, ni refusée', async (change) => {
      const { path, opened } = await asMember()
      expect((await edit(path, change)).status).toBe(200)
      for (const decision of [{ status: 'accepted' }, { status: 'rejected', reason: 'Motif' }]) expect(await send('POST', `${path}/review`, { ...decision, previous: read(opened) })).toMatchObject(CHANGED)

      const { data } = await api.call<BootstrapData>('admin', 'GET', '/bootstrap')
      const now = data.announcements.find((a) => a.id === opened.id)!
      expect(now).toMatchObject({ ...change, status: 'pending' })
      // Twice: the first answer was lost.
      for (let i = 0; i < 2; i++) expect(await send('POST', `${path}/review`, { status: 'accepted', previous: read(now) })).toMatchObject({ status: 201, data: { ...change, status: 'accepted' } })
    })

    it('déjà traitée par quelqu’un d’autre : la première décision reste', async () => {
      const { path, opened } = await asMember()
      const decide = (body: object, seen = opened) => send<Announcement>('POST', `${path}/review`, { ...body, previous: read(seen) })
      const refused = await decide({ status: 'rejected', reason: 'Motif A' })
      expect(refused.status).toBe(201)
      expect(await decide({ status: 'accepted' })).toMatchObject(CHANGED)
      expect(await decide({ status: 'rejected', reason: 'Motif B' })).toMatchObject(CHANGED)
      expect((await decide({ status: 'rejected', reason: 'Motif A' })).status).toBe(201)
      // Read again: the decision can change.
      expect((await decide({ status: 'accepted' }, refused.data)).data).toMatchObject({ status: 'accepted' })
    })

    it('modifiée au moment même où elle est relue : acceptée seulement telle que lue', async () => {
      for (let round = 0; round < 10; round++) {
        const { path, opened } = await asMember()
        const [changed, accepted] = await Promise.all([edit(path, { body: 'Dernière minute' }), send('POST', `${path}/review`, { status: 'accepted', previous: read(opened) })])
        expect([[200, 409], [409, 201]]).toContainEqual([changed.status, accepted.status])
        const { body, status } = await api.prisma.announcement.findUniqueOrThrow({ where: { id: opened.id } })
        expect({ body, status }).toEqual(accepted.status === 201 ? { body: 'Texte', status: 'accepted' } : { body: 'Dernière minute', status: 'pending' })
      }
    })

    it('la demande d’un autre : refusée de la même façon, que `previous` soit juste ou non', async () => {
      const { path } = await announcement()
      const answers = await Promise.all(['Texte', 'autre'].map((body) => edit(path, { title: 'x', previous: { body } })))
      expect(answers.map((a) => a.status)).toEqual([403, 403])
      expect(answers[0].text).toBe(answers[1].text)
    })

    it('modifiée par son auteur pendant qu’elle est acceptée : jamais changée après l’accord', async () => {
      for (let round = 0; round < 10; round++) {
        const { path, opened } = await asMember()
        const [changed, accepted] = await Promise.all([edit(path, { body: 'Dernière minute', previous: { body: 'Texte' } }), send<Announcement>('POST', `${path}/review`, { status: 'accepted' })])
        expect(accepted.status).toBe(201)
        expect([200, 409]).toContain(changed.status)
        const { body, status } = await api.prisma.announcement.findUniqueOrThrow({ where: { id: opened.id } })
        expect({ body, status }).toEqual({ body: changed.status === 200 ? 'Dernière minute' : 'Texte', status: 'accepted' })
      }
    })
  })

  it('responsables délégués et responsable d’un groupe : ce que leur écran a reçu suffit pour enregistrer', async () => {
    const { opened: place, groupPath } = await meeting()
    const { opened: past } = await event({ start: '2026-01-05T18:00:00.000Z', registration: { maxPerSignup: 1, question: '' }, bookings: [{ resourceId: ROOM, quantity: 1 }] })
    await send('POST', '/headcounts', { eventId: (past as CalendarEvent).id, total: 10, adults: 4, children: 6 })
    await announcement()
    await plan()
    await pathway()
    const personId = await api.newPerson()
    const member = await api.signIn(personId, 'member')
    await send('PATCH', groupPath, { leaderId: personId })
    const delegate = async (permission: Permission) => {
      const id = await api.newPerson()
      const token = await api.signIn(id, 'member')
      const role = await api.prisma.accessRole.create({ data: { name: `${RUN} ${permission}`, permissions: [permission] } })
      await api.prisma.user.update({ where: { personId: id }, data: { accessRoles: { connect: { id: role.id } } } })
      return token
    }
    const mine = (row: { title?: string; name?: string }) => (row.title ?? row.name)!.startsWith(RUN)
    type Screen = { path: string; row: object; next: Record<string, unknown>; method?: string }
    const screens: [string, (data: BootstrapData) => Screen][] = [
      [await delegate('announcements'), (d) => pick('/announcements', d.announcements.find(mine)!, { body: 'Délégué', channels: ['site'] })],
      [await delegate('events'), (d) => pick('/events', d.events.find((e) => e.id === (past as CalendarEvent).id)!, { description: 'Délégué', bookings: [], registration: null })],
      [await delegate('planning'), (d) => pick('/plans', d.plans.find(mine)!, { title: `${RUN} délégué`, series: 'Délégué' })],
      [await delegate('attendance'), (d) => ({ ...pick('/headcounts', d.headcounts!.find((h) => h.eventId === (past as CalendarEvent).id)!, { total: 12, adults: 5, children: 7 }), method: 'PUT' })],
      [await delegate('pathways'), (d) => pick('/pathways', d.pathways!.find(mine)!, { name: `${RUN} délégué` })],
      [member, (d) => pick(`${groupPath}/meetings`, d.groupMeetings.find((m) => m.id === place.id)!, { date: `${YEAR}-01-08`, startTime: '18:00', endTime: '19:00', note: 'Délégué' })],
    ]
    const pick = (path: string, row: { id: string }, next: Record<string, unknown>): Screen => ({ path: `${path}/${row.id}`, row, next })
    for (const [token, open] of screens) {
      const { data } = await api.callAs<BootstrapData>(token, 'GET', '/bootstrap')
      // An old event is read with the history, by those who may.
      const history = await api.callAs<Pick<BootstrapData, 'events'>>(token, 'GET', '/history/events')
      const { path, row, next, method = 'PATCH' } = open(history.status === 200 ? { ...data, events: history.data.events } : data)
      const previous = Object.fromEntries(Object.keys(next).map((field) => [field, (row as Record<string, unknown>)[field] ?? null]))
      const saved = await api.callAs(token, method, path, { ...next, previous })
      expect(saved.status, `${path} ${saved.text}`).toBe(200)
      const [field] = Object.keys(next)
      const other = method === 'PUT' ? { total: 20, adults: 9, children: 11 } : { [field]: field === 'channels' ? ['culte'] : field === 'date' ? `${YEAR}-01-09` : `${RUN} trop tard` }
      expect(await api.callAs(token, method, path, { ...other, previous }), path).toMatchObject(REFUSED)
    }
  })

  it('sans `previous`, la liste est remplacée ; un `previous` illisible est refusé', async () => {
    const { path } = await song()
    expect((await send('PATCH', path, { sections: [text('B')] })).status).toBe(200)
    for (const previous of [null, 'texte', 3]) expect((await send('PATCH', path, { title: `${RUN} x`, previous })).status).toBe(400)
  })
})
