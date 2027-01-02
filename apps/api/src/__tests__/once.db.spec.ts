/**
 * Le même envoi plusieurs fois, contre une vraie base et par les vraies routes : un seul élément, une seule ligne au journal.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run once.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { CreatedApiKey, Group, Plan } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { PrismaService } from '../prisma/prisma.service'
import { YEAR } from './future'
import { startApi, type Who } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const SONG = { title: RUN, sections: [{ type: 'couplet', text: 'Paroles inventées' }] }
const TAKEN = 'Cet élément existe déjà.'

describe.skipIf(!url)('envois répétés, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let prisma: PrismaService
  let otherAdmin: string
  let otherMember: string
  let authors: string[]
  /** Ids sent, to clean up. */
  const sent: string[] = []
  const newId = () => {
    const id = randomUUID()
    sent.push(id)
    return id
  }
  const make = async <T = { id: string }>(path: string, body: object) => {
    const res = await api.call<T>('admin', 'POST', path, { ...body, id: newId() })
    expect(res.status, `${path} ${res.text}`).toBe(201)
    return res.data
  }
  /** Lines of the journal by the people of this test. */
  const lines = async () => {
    await api.journalWritten()
    return prisma.journalEntry.count({ where: { authorId: { in: authors } } })
  }

  const paths: Record<string, () => Promise<{ who?: Who; path: string; body: object }>> = {}
  const future = `${YEAR}-01-06T09:00:00.000Z`
  const past = '2020-01-05T09:00:00.000Z'
  const newEvent = (over: object = {}) => ({ title: RUN, category: 'communaute', start: future, durationMin: 60, checkInEnabled: true, ...over })
  const newGroup = (access = 'open') => make<Group>('/groups', { name: RUN, category: 'maison', access })
  const newType = () => make('/service-types', { name: RUN, defaultTime: '10:00' })
  const newTeam = async (serviceTypeId: string) => make('/teams', { name: RUN, positions: ['Chant'], serviceTypeIds: [serviceTypeId] })
  const newPlan = async (serviceTypeId?: string) => make<Plan>('/plans', { serviceTypeId: serviceTypeId ?? (await newType()).id, title: RUN, date: future })

  paths.accessRole = async () => ({ path: '/access-roles', body: { name: RUN, permissions: ['songs'] } })
  paths.person = async () => ({ path: '/people', body: { firstName: 'Double', lastName: RUN, gender: 'F', status: 'membre', email: '', phone: '', address: '', city: '', tags: [], joinedAt: '2026-01-01' } })
  const DUPLICATES = `Prénom;Nom;Genre\nDouble;${RUN};F\nDouble;${RUN};F\n`
  paths.peopleImport = async () => ({ path: '/people/import', body: { file: Buffer.from(DUPLICATES).toString('base64'), mapping: { firstName: 0, lastName: 1, gender: 2 }, includeDuplicates: [2, 3] } })
  paths.household = async () => ({ path: '/households', body: { name: RUN, members: [{ personId: await api.newPerson(), role: 'adulte' }] } })
  paths.personList = async () => ({ path: '/person-lists', body: { name: RUN, criteria: { status: 'membre' } } })
  paths.customField = async () => ({ path: '/custom-fields', body: { name: `${RUN} champ`, type: 'choice', options: [{ name: 'A' }, { name: 'B' }] } })
  for (const list of ['statuses', 'eventCategories', 'groupCategories']) paths[list] = async () => ({ path: `/list-choices/${list}`, body: { name: RUN, color: 'pink' } })
  paths.pastoralNote = async () => ({ path: '/pastoral-notes', body: { personId: api.ids.member, text: RUN } })
  paths.automation = async () => ({ path: '/automations', body: { trigger: 'newMember', title: RUN, days: 3 } })
  paths.task = async () => ({ path: '/tasks', body: { title: RUN } })
  const newPathway = () => ({ name: `${RUN} ${newId()}`, steps: [{ name: 'Un', days: 7 }, { name: 'Deux' }] })
  paths.pathway = async () => ({ path: '/pathways', body: newPathway() })
  paths.followUp = async () => ({ path: `/pathways/${(await make('/pathways', newPathway())).id}/follow-ups`, body: { personId: await api.newPerson() } })
  paths.form = async () => ({ path: '/forms', body: { title: RUN, questions: [{ title: 'Q', type: 'choice', required: false, options: [{ name: 'A' }, { name: 'B' }] }] } })
  paths.donation = async () => ({ path: '/donations', body: { amount: 10, fund: 'offrandes', method: 'especes', recurring: false } })
  paths.event = async () => ({ path: '/events', body: newEvent() })
  const EVENTS = `Titre;Date;Heure de début\n${RUN};06/01/${YEAR};10:00\n${RUN};06/01/${YEAR};10:00\n`
  paths.eventsImport = async () => ({ path: '/events/import', body: { file: Buffer.from(EVENTS).toString('base64'), includeDuplicates: [2, 3] } })
  paths.childCheckIn = async () => ({ ...(await paths.checkIn()), path: '/check-ins/children' })
  paths.checkIn = async () => ({ path: '/check-ins', body: { personId: await api.newPerson(), date: `${YEAR}-01-06`, eventId: (await make('/events', newEvent())).id, eventName: RUN } })
  paths.registration = async () => ({ who: 'member', path: `/events/${(await make('/events', newEvent({ registration: { capacity: 5, maxPerSignup: 2, deadline: null, question: '' } }))).id}/registrations`, body: { seats: 2 } })
  paths.allocation = async () => ({ path: `/events/${(await make('/events', newEvent())).id}/allocations`, body: { name: 'Bus', slots: [{ id: newId(), name: 'Bus 1', capacity: 50 }] } })
  paths.resource = async () => ({ path: '/resources', body: { name: RUN, kind: 'room' } })
  paths.headcount = async () => ({ path: '/headcounts', body: { eventId: (await make('/events', newEvent({ start: past }))).id, total: 12 } })
  paths.announcement = async () => ({ who: 'member', path: '/announcements', body: { title: RUN, body: 'x', contact: 'x', channels: ['portail'], startDate: `${YEAR}-01-01`, endDate: `${YEAR}-01-08` } })
  paths.eventRequest = async () => ({ who: 'member', path: '/event-requests', body: { title: RUN, start: future, durationMin: 60 } })
  paths.group = async () => ({ path: '/groups', body: { name: RUN, category: 'maison' } })
  paths.joinRequest = async () => ({ who: 'member', path: `/groups/${(await newGroup('request')).id}/requests`, body: { message: 'x' } })
  paths.message = async () => {
    const { id } = await newGroup()
    await api.call('member', 'POST', `/groups/${id}/join`)
    await api.callAs(otherMember, 'POST', `/groups/${id}/join`)
    return { who: 'member', path: `/groups/${id}/messages`, body: { text: 'x' } }
  }
  paths.privateMessage = async () => {
    const { path } = await paths.message()
    const other = await prisma.groupMember.findFirstOrThrow({ where: { groupId: path.split('/')[2], personId: { not: api.ids.member } } })
    return { who: 'member', path: '/private-messages', body: { personId: other.personId, text: 'x' } }
  }
  /** Written without a line in the journal. */
  const UNTOLD = ['privateMessage']
  paths.groupLink = async () => ({ path: `/groups/${(await newGroup()).id}/links`, body: { title: 'x', url: 'https://exemple.fr' } })
  paths.meeting = async () => ({ path: `/groups/${(await newGroup()).id}/meetings`, body: { date: `${YEAR}-01-06`, startTime: '19:00', endTime: '20:00', everyWeeks: 1, occurrences: 5 } })
  paths.serviceType = async () => ({ path: '/service-types', body: { name: RUN, defaultTime: '10:00' } })
  paths.team = async () => ({ path: '/teams', body: { name: RUN, positions: ['Chant'], serviceTypeIds: [(await newType()).id] } })
  paths.plan = async () => ({ path: '/plans', body: { serviceTypeId: (await newType()).id, title: RUN, date: future } })
  paths.planItem = async () => ({ path: `/plans/${(await newPlan()).id}/items`, body: { kind: 'item', title: RUN, durationMin: 5 } })
  paths.assignment = async () => {
    const type = await newType()
    return { path: `/plans/${(await newPlan(type.id)).id}/assignments`, body: { personId: await api.newPerson(), teamId: (await newTeam(type.id)).id, position: 'Chant' } }
  }
  paths.openPosition = async () => {
    const type = await newType()
    return { path: `/plans/${(await newPlan(type.id)).id}/open-positions`, body: { teamId: (await newTeam(type.id)).id, position: 'Chant', seats: 1 } }
  }
  paths.song = async () => ({ path: '/songs', body: SONG })
  paths.songsImport = async () => ({ path: '/songs/import', body: { songs: [SONG, SONG].map((s) => ({ ...s, allowDuplicate: true })) } })
  paths.arrangement = async () => ({ path: `/songs/${(await make('/songs', SONG)).id}/arrangements`, body: { name: 'x' } })
  paths.unavailability = async () => ({ who: 'member', path: '/unavailabilities', body: { startDate: '2030-01-01', endDate: '2030-01-02' } })
  paths.signUp = async () => {
    const { path, body } = await paths.openPosition()
    await prisma.person.update({ where: { id: api.ids.member }, data: { tags: [RUN] } })
    return { who: 'member', path: `/open-positions/${(await make(path, body)).id}/sign-up`, body: {} }
  }
  paths.acceptedAccount = async () => {
    const seen = { firstName: 'Test', lastName: RUN, email: `${newId()}@exemple.fr`, phone: '', message: '' }
    const { id } = await prisma.accountRequest.create({ data: { ...seen, passwordHash: 'x' } })
    return { path: `/account-requests/${id}/accept`, body: { previous: seen } }
  }
  paths.acceptedEvent = async () => ({ path: `/event-requests/${(await make('/event-requests', { title: RUN, start: future, durationMin: 60 })).id}/accept`, body: newEvent() })

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    prisma = api.prisma
    otherAdmin = await api.signIn(await api.newPerson(), 'admin')
    otherMember = await api.signIn(await api.newPerson(), 'member')
    authors = (await prisma.user.findMany({ where: { person: { lastName: RUN } } })).map((u) => u.id)
  })
  afterAll(async () => {
    await prisma.creation.deleteMany({ where: { id: { in: sent } } })
    await prisma.accessRole.deleteMany({ where: { name: RUN } })
    await prisma.apiKey.deleteMany({ where: { name: RUN } })
    for (const table of ['form', 'announcement', 'eventRequest', 'plan', 'automation', 'task', 'song'] as const) await (prisma[table] as typeof prisma.task).deleteMany({ where: { title: RUN } })
    await prisma.headcount.deleteMany({ where: { id: { in: sent } } })
    await prisma.donation.deleteMany({ where: { id: { in: sent } } })
    await prisma.calendarEvent.deleteMany({ where: { title: RUN } })
    for (const table of ['household', 'personList', 'group', 'team', 'serviceType', 'resource', 'membershipStatus', 'eventCategory', 'groupCategory'] as const) await (prisma[table] as typeof prisma.group).deleteMany({ where: { name: RUN } })
    await prisma.pathwayFollowUp.deleteMany({ where: { pathway: { name: { startsWith: RUN } } } })
    await prisma.pathway.deleteMany({ where: { name: { startsWith: RUN } } })
    await prisma.customField.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.stop()
  })

  it.each(Object.keys(paths))('%s : cinq envois en même temps puis un autre, un seul élément', async (name) => {
    const { who = 'admin', path, body } = await paths[name]()
    const id = newId()
    const before = await lines()
    const answers = await Promise.all(Array.from({ length: 5 }, () => api.call(who, 'POST', path, { ...body, id })))
    answers.push(await api.call(who, 'POST', path, { ...body, id }))
    for (const a of answers) expect(a, answers[0].text).toEqual(answers[0])
    expect(answers[0].status, answers[0].text).toBe(201)
    expect(await prisma.creation.count({ where: { id } })).toBe(1)

    // Someone else with the same id learns nothing, whatever they send.
    const stranger = await api.callAs(who === 'admin' ? otherAdmin : otherMember, 'POST', path, { ...body, id })
    expect(stranger).toMatchObject({ status: 409, data: { message: TAKEN } })
    expect(await lines()).toBe(before + (UNTOLD.includes(name) ? 0 : 1))
  })

  it('un import envoyé deux fois, doublons acceptés compris : rien n’est créé en plus', async () => {
    const people = () => prisma.person.count({ where: { lastName: RUN, firstName: 'Double' } })
    const songs = () => prisma.song.count({ where: { title: RUN } })
    const events = () => prisma.calendarEvent.count({ where: { title: RUN } })
    for (const [name, count, answer] of [['peopleImport', people, { created: 2, skippedDuplicates: 0 }], ['songsImport', songs, { created: 2 }], ['eventsImport', events, { created: 2, skippedDuplicates: 0 }]] as const) {
      const { path, body } = await paths[name]()
      const before = await count()
      const id = newId()
      for (let i = 0; i < 3; i++) expect(await api.call('admin', 'POST', path, { ...body, id })).toMatchObject({ status: 201, data: answer })
      expect(await count(), name).toBe(before + 2)
    }
  })

  it('une série de rencontres envoyée deux fois au même instant n’a que ses rencontres', async () => {
    const { path, body } = await paths.meeting()
    const id = newId()
    await Promise.all([1, 2, 3].map(() => api.call('admin', 'POST', path, { ...body, id })))
    expect(await prisma.groupMeeting.count({ where: { groupId: path.split('/')[2] } })).toBe(5)
  })

  it('autre type, contenu changé, élément supprimé : refusé, sans rien écrire', async () => {
    const { id } = await make('/tasks', { title: RUN })
    expect(await api.call('admin', 'POST', '/songs', { id, ...SONG })).toMatchObject({ status: 409, data: { message: TAKEN } })
    const changed = await api.call('admin', 'POST', '/tasks', { id, title: RUN, details: 'plus' })
    expect(changed).toMatchObject({ status: 409, text: expect.stringContaining('sans vos derniers changements') })
    expect(await prisma.task.findUniqueOrThrow({ where: { id } })).toMatchObject({ details: '' })
    await api.call('admin', 'DELETE', `/tasks/${id}`)
    expect(await api.call('admin', 'POST', '/tasks', { id, title: RUN })).toMatchObject({ status: 409, text: expect.stringContaining('Votre premier envoi a bien été enregistré, mais') })
    expect(await prisma.task.count({ where: { id } })).toBe(0)
  })

  it('un identifiant d’avant, sans création connue : refus de la base, avec les mêmes mots', async () => {
    const { id } = await make('/tasks', { title: RUN })
    await prisma.creation.delete({ where: { id } })
    expect(await api.call('admin', 'POST', '/tasks', { id, title: RUN })).toMatchObject({ status: 409, data: { message: TAKEN } })
  })

  it('une clé d’accès : une seule, et la clé elle-même dans une seule réponse', async () => {
    const id = newId()
    const before = await lines()
    const body = { id, name: RUN, contents: ['events'] }
    const answers = await Promise.all([1, 2, 3, 4, 5].map(() => api.call<CreatedApiKey>('admin', 'POST', '/api-keys', body)))
    expect(answers.map((a) => a.status)).toEqual(Array(5).fill(201))
    expect(answers.filter((a) => a.data.secret)).toHaveLength(1)
    const again = await api.call<CreatedApiKey>('admin', 'POST', '/api-keys', body)
    expect(again).toMatchObject({ status: 201, data: { apiKey: answers[0].data.apiKey } })
    expect(again.data).not.toHaveProperty('secret')
    expect(await prisma.apiKey.count({ where: { name: RUN } })).toBe(1)
    expect(await api.callAs(otherAdmin, 'POST', '/api-keys', body)).toMatchObject({ status: 409, data: { message: TAKEN } })
    expect(await lines()).toBe(before + 1)
  })

  it('une création refusée ne garde pas son identifiant : corrigée, elle passe', async () => {
    const id = newId()
    const open = { path: `/plans/${randomUUID()}/items`, body: { id, kind: 'item', title: RUN, durationMin: 5 } }
    expect((await api.call('admin', 'POST', open.path, open.body)).status).toBe(404)
    expect((await api.call('admin', 'POST', `/plans/${(await newPlan()).id}/items`, open.body)).status).toBe(201)
  })

  it('les créations de plus de deux jours sont oubliées', async () => {
    const old = newId()
    await prisma.creation.create({ data: { id: old, kind: 'task', authorId: 'x', contentHash: 'x', createdAt: new Date(Date.now() - 3 * 24 * 3_600_000) } })
    await make('/tasks', { title: RUN })
    await expect.poll(() => prisma.creation.count({ where: { id: old } })).toBe(0)
  })
})
