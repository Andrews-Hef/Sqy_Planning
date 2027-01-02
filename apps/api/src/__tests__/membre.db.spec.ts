/**
 * Ce qu'un membre, puis chaque droit délégué seul, lit et peut écrire quand toutes les fonctions contiennent des données d'un autre, par les vraies routes.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run membre.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { CalendarEvent, DepartmentRequest, Form, Group, GroupLink, GroupMeeting, RolePermission, Plan, SentPrivateMessage } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PERMISSIONS } from '../access-roles/rules'
import type { DepartmentRequestSettings, Prisma } from '../generated/prisma/client'
import { YEAR } from './future'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
/** Marks what only the other person, their group or the admins may read. */
const hidden = (what: string) => `cache_${what}_${RUN}`
const pdf = (name: string) => {
  const form = new FormData()
  form.set('name', name)
  form.set('file', new Blob(['%PDF-1.7 essai']))
  return form
}
const START = `${YEAR}-01-06T09:00:00.000Z`
const DAY = `${YEAR}-01-06`

describe.skipIf(!url)('un membre face aux données d’un autre, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let other: string
  let asOther: string
  /** Every address that gives data to someone in charge, with the ids of what the other person did. */
  let reads: string[]
  /** A follow-up that is over: it holds no text to mark. */
  let finished: string
  let requestSettings: DepartmentRequestSettings | null
  let writes: [method: string, path: string, body: object | undefined, status: number][]

  const make = async <T = { id: string }>(token: string | null, method: string, path: string, body?: object) => {
    const res = token ? await api.callAs<T>(token, method, path, body) : await api.call<T>('admin', method, path, body)
    expect(res.status, `${path} ${res.text}`).toBeLessThan(300)
    return res.data
  }

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    other = await api.newPerson('Autre')
    reads = ['/bootstrap', '/me/data', '/people/export', `/people/${other}/data`, '/journal', '/headcounts/export', `/stats?from=${DAY}&to=${DAY}`, `/history/people/${other}`, ...['announcements', 'donations', 'events', 'pastoral', 'plans', 'tasks'].map((what) => `/history/${what}`)]
    asOther = await api.signIn(other, 'member')
    await make(null, 'POST', '/list-choices/statuses', { name: hidden('statut'), color: 'pink' })
    const field = await make(null, 'POST', '/custom-fields', { name: hidden('champ'), type: 'text' })
    await make(null, 'PATCH', `/people/${other}`, { email: `cache_mail_${RUN}@exemple.fr`, phone: hidden('tel'), address: hidden('adresse'), city: hidden('ville'), notes: hidden('note'), tags: [hidden('etiquette')], customValues: [{ fieldId: field.id, value: hidden('valeur') }] })
    await make(null, 'PATCH', `/people/${api.ids.member}`, { notes: hidden('suivi') })

    const type = await make(null, 'POST', '/service-types', { name: RUN, defaultTime: '10:00' })
    const team = await make(null, 'POST', '/teams', { name: RUN, positions: ['a', 'b'], serviceTypeIds: [type.id] })
    const song = await make(null, 'POST', '/songs', { title: hidden('chant'), sections: [{ type: 'couplet', text: hidden('paroles') }] })
    await make(null, 'POST', `/songs/${song.id}/files`, pdf(hidden('fichier')))
    const plan = await make(null, 'POST', '/plans', { serviceTypeId: type.id, title: RUN, date: START })
    await make(null, 'POST', `/plans/${plan.id}/items`, { kind: 'song', title: RUN, durationMin: 3, songId: song.id })
    const { assignments } = await make<Plan>(null, 'POST', `/plans/${plan.id}/assignments`, { personId: other, teamId: team.id, position: 'a' })
    const open = await make(null, 'POST', `/plans/${plan.id}/open-positions`, { teamId: team.id, position: 'b', seats: 1 })
    const away = await make(asOther, 'POST', '/unavailabilities', { startDate: DAY, endDate: DAY, reason: hidden('motif') })

    const inGroup = async (access: Group['access']) => {
      const { id } = await make(null, 'POST', '/groups', { name: access === 'confidential' ? hidden('groupe') : RUN, category: 'maison', access, leaderId: other })
      await make(asOther, 'POST', `/groups/${id}/messages`, { text: hidden('message') })
      const [meeting] = await make<GroupMeeting[]>(asOther, 'POST', `/groups/${id}/meetings`, { date: DAY, startTime: '10:00', endTime: '11:00', note: hidden('rencontre') })
      const link = await make<GroupLink>(asOther, 'POST', `/groups/${id}/links`, { title: hidden('lien'), url: 'https://exemple.fr' })
      const file = await make(asOther, 'POST', `/groups/${id}/files`, pdf(hidden('document')))
      reads.push(`/groups/${id}/messages`, `/history/groups/${id}`)
      const refused = access === 'confidential' ? 404 : 403
      const path = `/groups/${id}`
      return [
        ['POST', `${path}/join`, undefined, refused],
        ['POST', `${path}/messages`, { text: 'x' }, refused],
        ['PUT', `${path}/meetings/${meeting.id}/response`, { answer: 'yes' }, refused],
        ['PATCH', `${path}/meetings/${meeting.id}`, { note: 'x' }, refused],
        ['DELETE', `${path}/links/${link.id}`, undefined, refused],
        ['DELETE', `${path}/files/${file.id}`, undefined, refused],
        ['DELETE', `${path}/members/${other}`, undefined, refused],
      ] satisfies typeof writes
    }
    const groups = [...(await inGroup('confidential')), ...(await inGroup('request'))]

    const event = await make<CalendarEvent>(null, 'POST', '/events', { title: RUN, category: 'communaute', start: START, durationMin: 60, checkInEnabled: true, registration: { maxPerSignup: 2, question: 'q' } })
    const signUp = await make(asOther, 'POST', `/events/${event.id}/registrations`, { seats: 1, answer: hidden('reponse') })
    // The split of the others, even shown to those signed up: neither its name nor theirs, nor any slot.
    const bus = { id: randomUUID(), name: hidden('emplacement') }
    const split = await make(null, 'POST', `/events/${event.id}/allocations`, { name: hidden('repartition'), slots: [bus] })
    await make(null, 'PUT', `/allocations/${split.id}/placements/${signUp.id}`, { slotId: bus.id })
    await make(null, 'PATCH', `/allocations/${split.id}`, { shown: true })
    // Over for years: no longer in /bootstrap.
    await make(null, 'POST', '/announcements', { title: hidden('archive'), body: 'x', startDate: '2020-01-05', endDate: '2020-01-05', contact: 'x', channels: ['culte'], accept: true })
    const announcement = await make(asOther, 'POST', '/announcements', { title: hidden('annonce'), body: 'x', startDate: DAY, endDate: DAY, contact: 'x', channels: ['portail'] })
    const request = await make(asOther, 'POST', '/event-requests', { title: hidden('demande'), start: START, durationMin: 60 })
    await make(null, 'POST', '/households', { name: hidden('foyer'), members: [{ personId: other, role: 'adulte' }] })
    await make(null, 'POST', '/tasks', { title: hidden('tache'), personId: api.ids.member })
    const pathway = await make(null, 'POST', '/pathways', { name: hidden('parcours'), steps: [{ name: 'x' }] })
    const followUp = await make(null, 'POST', `/pathways/${pathway.id}/follow-ups`, { personId: other })
    await make(null, 'POST', `/pathway-follow-ups/${followUp.id}/end`, { outcome: 'completed' })
    finished = followUp.id
    await make(null, 'POST', '/pastoral-notes', { personId: other, text: hidden('pastoral') })
    await make(null, 'POST', '/pastoral-notes', { personId: api.ids.member, text: hidden('pastoral') })
    await api.prisma.accountRequest.create({ data: { firstName: hidden('inscription'), lastName: RUN, email: `${RUN}-demande@exemple.fr`, message: hidden('inscription'), passwordHash: hidden('secret') } })
    await make(null, 'POST', '/api-keys', { name: hidden('cle'), contents: ['events'] })
    await make(null, 'POST', '/person-lists', { name: hidden('liste'), criteria: { status: 'membre' } })
    const questions = [{ title: 'q', type: 'text', required: false }]
    const draft = await make<Form>(null, 'POST', '/forms', { title: hidden('brouillon'), questions })
    const form = await make<Form>(null, 'POST', '/forms', { title: RUN, questions })
    await make(null, 'POST', `/forms/${form.id}/open`)
    await make(asOther, 'PUT', `/forms/${form.id}/response`, { revision: form.revision, answers: [{ questionId: form.questions[0].id, value: hidden('formulaire') }] })

    // Private between two people: not even a super-admin reads it, but the one message that was reported.
    const third = await api.newPerson('Tiers')
    const asThird = await api.signIn(third, 'member')
    await make(asThird, 'PUT', '/directory/me', { listed: true, showPhone: false, showEmail: false, showCity: false, showBirthday: false })
    const write = (text: string) => make<SentPrivateMessage>(asOther, 'POST', '/private-messages', { id: randomUUID(), personId: third, text })
    const { conversation, message } = await write(hidden('prive'))
    const reported = await write(hidden('signale'))
    await make(asThird, 'POST', `/private-messages/${conversation.id}/messages/${reported.message.id}/report`, { reason: hidden('plainte') })
    const report = await api.prisma.privateMessageReport.findUniqueOrThrow({ where: { messageId: reported.message.id } })
    const talk = `/private-messages/${conversation.id}`
    reads.push('/private-messages', '/private-messages/contacts', talk, '/private-messages/reports')

    // Private between its author and the department: no right opens it, nor its settings.
    requestSettings = await api.prisma.departmentRequestSettings.findUnique({ where: { id: 1 } })
    const { id: recipient } = await api.prisma.user.findUniqueOrThrow({ where: { personId: api.ids.admin } })
    const steps = [{ departmentId: RUN, questions: ['q'], optional: false, requires: [] }]
    const { revision } = await make<{ revision: number }>(null, 'PATCH', '/department-requests/settings', {
      departments: [{ id: RUN, name: RUN, recipientIds: [recipient] }, { id: `${RUN}-b`, name: hidden('departement'), recipientIds: [] }],
      circuits: [{ id: RUN, name: RUN, description: '', enabled: true, steps }],
      removedDepartments: [], removedCircuits: [],
    })
    const ask = () => make<DepartmentRequest>(asOther, 'POST', '/department-requests', { id: randomUUID(), revision, circuitId: RUN, title: hidden('sollicitation'), parts: [{ departmentId: RUN, answers: [hidden('volet')] }] })
    const [asked, withdrawn] = [await ask(), await ask()]
    await make(asOther, 'POST', `/department-requests/${withdrawn.id}/withdraw`)
    reads.push('/department-requests', '/department-requests/past/mine', '/department-requests/past/inbox', '/department-requests/settings')

    reads.push(`/history/songs/${song.id}`, `/history/plans/${plan.id}/songs`, `/history/events/${event.id}`, `/history/pathways/${pathway.id}`, `/forms/${form.id}/responses`, `/forms/${form.id}/export`)
    writes = [
      ...groups,
      ['POST', `${talk}/read`, { upTo: message.id }, 404],
      ['PUT', `${talk}/block`, { blocked: true }, 404],
      ['DELETE', `${talk}/messages/${message.id}`, undefined, 404],
      ['POST', `${talk}/messages/${message.id}/report`, {}, 404],
      ['POST', `/private-messages/reports/${report.id}/handle`, undefined, 403],
      ['PATCH', `/plans/${plan.id}/assignments/${assignments[0].id}`, { status: 'declined' }, 403],
      ['POST', `/department-requests/${asked.id}/withdraw`, undefined, 404],
      ['POST', `/department-requests/parts/${asked.parts[0].id}/decision`, { revision: 0, action: 'accept', text: '' }, 404],
      ['POST', `/open-positions/${open.id}/sign-up`, {}, 403],
      ['DELETE', `/unavailabilities/${away.id}`, undefined, 403],
      ['PUT', `/service-preferences/${other}`, { serviceTypeIds: [] }, 403],
      ['DELETE', `/registrations/${signUp.id}`, undefined, 403],
      ['PATCH', `/announcements/${announcement.id}`, { title: 'x' }, 403],
      ['DELETE', `/event-requests/${request.id}`, undefined, 403],
      ['PUT', `/forms/${draft.id}/response`, { revision: draft.revision, answers: [] }, 404],
      ['PUT', `/forms/${form.id}/response`, { revision: form.revision, answers: [], personId: other }, 400],
    ]
  }, 60_000)

  afterAll(async () => {
    const { prisma } = api
    const mine = { contains: RUN }
    await prisma.plan.deleteMany({ where: { title: mine } })
    for (const table of ['song', 'calendarEvent', 'announcement', 'eventRequest', 'task', 'form'] as const) await (prisma[table] as typeof prisma.task).deleteMany({ where: { title: mine } })
    for (const table of ['team', 'serviceType', 'group', 'household', 'pathway', 'personList', 'customField', 'membershipStatus'] as const) await (prisma[table] as typeof prisma.group).deleteMany({ where: { name: mine } })
    await prisma.accountRequest.deleteMany({ where: { lastName: RUN } })
    await prisma.accessRole.deleteMany({ where: { name: mine } })
    await prisma.apiKey.deleteMany({ where: { name: mine } })
    await prisma.departmentRequestSettings.deleteMany()
    if (requestSettings) await prisma.departmentRequestSettings.create({ data: requestSettings as Prisma.DepartmentRequestSettingsCreateInput })
    await api.stop()
  })

  it('ne reçoit rien de ce qui est réservé, ni à l’écran, ni dans ses données, ni dans son agenda', async () => {
    const read = async (path: string) => (await api.call('member', 'GET', path)).text
    const { data } = await api.call<{ token: string }>('member', 'POST', '/calendar/subscription')
    // The name of a team's tag is part of the team, which everybody sees: here it is the default one.
    for (const path of ['/bootstrap', '/me/data', '/organization', '/public-page', '/department-requests', '/department-requests/past/mine', '/department-requests/past/inbox', `/calendar/feed/${data.token}.ics`]) expect((await read(path)).match(/cache_[a-z]+/g), path).toBeNull()
    expect(await read('/bootstrap')).not.toContain(finished)
    // The marks are really there: the admin gets them.
    expect((await api.call('admin', 'GET', '/bootstrap')).text).toContain(hidden('note'))
    expect((await api.call('admin', 'GET', '/bootstrap')).text).toContain(hidden('inscription'))
    expect((await api.call('admin', 'GET', '/bootstrap')).text).toContain(hidden('cle'))
    for (const path of reads) expect((await api.call('admin', 'GET', path)).text, path).not.toContain(hidden('secret'))
    expect((await api.call('admin', 'GET', '/department-requests')).text).toContain(hidden('volet'))
    expect((await api.call('admin', 'GET', '/department-requests/past/inbox')).text).toContain(hidden('volet'))
    // A private message: no admin at all, whatever the address. The reported one: in the reports only.
    for (const path of reads) {
      const text = (await api.call('admin', 'GET', path)).text
      expect(text, path).not.toContain(hidden('prive'))
      if (path !== '/private-messages/reports') expect(text, path).not.toMatch(/cache_(signale|plainte)/)
    }
    expect((await api.call('admin', 'GET', '/private-messages/reports')).text).toContain(hidden('signale'))
    expect((await api.callAs(asOther, 'GET', reads.find((path) => /^\/private-messages\/[\da-f]{8}-/.test(path))!)).text).toContain(hidden('prive'))
    // Another admin, who is not a recipient, reads none of it.
    const asAdmin = await api.signIn(await api.newPerson(), 'admin')
    for (const path of reads) expect((await api.callAs(asAdmin, 'GET', path)).text, path).not.toMatch(/cache_(volet|sollicitation)/)
    // An admin reads the pastoral notes only once given the right.
    await api.prisma.user.updateMany({ where: { person: { lastName: RUN, firstName: 'Test' }, role: 'admin' }, data: { seesPastoral: false } })
    for (const path of reads) expect((await api.callAs(asAdmin, 'GET', path)).text, path).not.toContain(hidden('pastoral'))
    expect((await api.call('admin', 'GET', '/history/pastoral')).text).toContain(hidden('pastoral'))
  })

  it('ne peut rien changer à la place d’un autre, même avec les bons ids', async () => {
    for (const [method, path, body, status] of writes) expect((await api.call('member', method, path, body)).status, `${method} ${path}`).toBe(status)
    // A body naming someone else is ignored: it is always for the signed-in person.
    const { data } = await api.call<{ personId: string }>('member', 'POST', '/unavailabilities', { personId: other, startDate: DAY, endDate: DAY })
    expect(data.personId).toBe(api.ids.member)
  })

  /** Marks given by all the addresses this account may read. */
  const marks = async (token: string) => {
    const answers = await Promise.all(reads.map((path) => api.callAs(token, 'GET', path)))
    const text = answers.filter((a) => a.status === 200).map((a) => a.text).join()
    return [...new Set([...text.matchAll(new RegExp(`cache_([a-z]+)_${RUN}`, 'g'))].map((m) => m[1])), ...(text.includes(finished) ? ['suivi fini'] : [])].sort()
  }

  /** What each right alone lets read of someone else, in docs/roles-et-permissions.md. */
  const READS: Record<RolePermission, string[]> = {
    songs: ['chant', 'fichier', 'paroles'],
    teams: ['statut'],
    planning: ['chant', 'fichier', 'motif', 'paroles', 'statut'],
    announcements: ['annonce', 'archive'],
    attendance: ['emplacement', 'repartition', 'reponse', 'statut'],
    people: ['adresse', 'etiquette', 'mail', 'note', 'statut', 'suivi', 'tel', 'ville'],
    pathways: ['parcours', 'suivi fini'],
    stats: [],
    forms: ['brouillon', 'formulaire'],
    events: ['demande', 'emplacement', 'repartition', 'reponse', 'statut'],
  }

  it.each(PERMISSIONS)('le droit « %s » seul ne lit que ce qu’il gère', async (permission) => {
    const personId = await api.newPerson(permission)
    const token = await api.signIn(personId, 'member')
    await api.prisma.user.update({ where: { personId }, data: { accessRoles: { create: { name: `${RUN} ${permission}`, permissions: [permission] } } } })
    expect(await marks(token)).toEqual(READS[permission])
  })

  it('tous les droits réunis ne lisent rien de plus que chacun', async () => {
    const personId = await api.newPerson('Tous')
    const token = await api.signIn(personId, 'member')
    await api.prisma.user.update({ where: { personId }, data: { accessRoles: { create: { name: `${RUN} tous`, permissions: [...PERMISSIONS] } } } })
    expect(await marks(token)).toEqual([...new Set(Object.values(READS).flat())].sort())
  })

  it('un envoi répété après la perte du droit ne redonne pas ce qu’il avait créé', async () => {
    const personId = await api.newPerson('Ancien')
    const token = await api.signIn(personId, 'admin')
    const { id } = await make(null, 'POST', '/groups', { name: hidden('groupe'), category: 'maison', access: 'confidential', leaderId: personId })
    const event = await make(null, 'POST', '/events', { title: RUN, category: 'communaute', start: START, durationMin: 60, checkInEnabled: true, registration: { maxPerSignup: 2, question: 'q' } })
    const sent: [path: string, body: object, status: number][] = [
      [`/groups/${id}/messages`, { text: hidden('message') }, 404],
      [`/groups/${id}/meetings`, { date: DAY, startTime: '10:00', endTime: '11:00', note: hidden('rencontre') }, 404],
      [`/groups/${id}/links`, { title: hidden('lien'), url: 'https://exemple.fr' }, 404],
      ['/unavailabilities', { personId: other, startDate: DAY, endDate: DAY, reason: hidden('motif') }, 409],
      [`/events/${event.id}/registrations`, { personId: api.ids.member, seats: 1, answer: hidden('reponse') }, 409],
    ]
    for (const [, body] of sent) Object.assign(body, { id: randomUUID() })
    for (const [path, body] of sent) await make(token, 'POST', path, body)
    await api.prisma.user.update({ where: { personId }, data: { role: 'member' } })
    await make(null, 'DELETE', `/groups/${id}/members/${personId}`)
    for (const [path, body, status] of sent) {
      const again = await api.callAs(token, 'POST', path, body)
      expect(again.status, `${path} ${again.text}`).toBe(status)
      expect(again.text).not.toContain('cache_')
    }
  })
})
