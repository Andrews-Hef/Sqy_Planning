/**
 * Ce qu'un membre lit et peut écrire quand toutes les fonctions contiennent des données d'un autre, par les vraies routes.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run membre.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { CalendarEvent, Form, Group, GroupLink, GroupMeeting, Plan } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
/** Marks what only the other person, their group or the admins may read. */
const hidden = (what: string) => `cache_${what}_${RUN}`
const START = '2030-01-06T09:00:00.000Z'
const DAY = '2030-01-06'

describe.skipIf(!url)('un membre face aux données d’un autre, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let other: string
  let asOther: string
  let writes: [method: string, path: string, body: object | undefined, status: number][]

  const make = async <T = { id: string }>(token: string | null, method: string, path: string, body?: object) => {
    const res = token ? await api.callAs<T>(token, method, path, body) : await api.call<T>('admin', method, path, body)
    expect(res.status, `${path} ${res.text}`).toBeLessThan(300)
    return res.data
  }

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    other = await api.newPerson('Autre')
    asOther = await api.signIn(other, 'member')
    const field = await make(null, 'POST', '/custom-fields', { name: hidden('champ'), type: 'text' })
    await make(null, 'PATCH', `/people/${other}`, { email: `cache_mail_${RUN}@exemple.fr`, phone: hidden('tel'), address: hidden('adresse'), city: hidden('ville'), notes: hidden('note'), tags: [hidden('etiquette')], customValues: [{ fieldId: field.id, value: hidden('valeur') }] })
    await make(null, 'PATCH', `/people/${api.ids.member}`, { notes: hidden('suivi') })

    const type = await make(null, 'POST', '/service-types', { name: RUN, defaultTime: '10:00' })
    const team = await make(null, 'POST', '/teams', { name: RUN, positions: ['a', 'b'], serviceTypeIds: [type.id] })
    const song = await make(null, 'POST', '/songs', { title: hidden('chant'), sections: [{ type: 'couplet', text: 'Texte inventé' }] })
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
      const refused = access === 'confidential' ? 404 : 403
      const path = `/groups/${id}`
      return [
        ['POST', `${path}/join`, undefined, refused],
        ['POST', `${path}/messages`, { text: 'x' }, refused],
        ['PUT', `${path}/meetings/${meeting.id}/response`, { answer: 'yes' }, refused],
        ['PATCH', `${path}/meetings/${meeting.id}`, { note: 'x' }, refused],
        ['DELETE', `${path}/links/${link.id}`, undefined, refused],
        ['DELETE', `${path}/members/${other}`, undefined, refused],
      ] satisfies typeof writes
    }
    const groups = [...(await inGroup('confidential')), ...(await inGroup('request'))]

    const event = await make<CalendarEvent>(null, 'POST', '/events', { title: RUN, category: 'communaute', start: START, durationMin: 60, checkInEnabled: true, registration: { maxPerSignup: 2, question: 'q' } })
    const signUp = await make(asOther, 'POST', `/events/${event.id}/registrations`, { seats: 1, answer: hidden('reponse') })
    const announcement = await make(asOther, 'POST', '/announcements', { title: hidden('annonce'), body: 'x', startDate: DAY, endDate: DAY, contact: 'x', channels: ['portail'] })
    const request = await make(asOther, 'POST', '/event-requests', { title: hidden('demande'), start: START, durationMin: 60 })
    await make(null, 'POST', '/households', { name: hidden('foyer'), members: [{ personId: other, role: 'adulte' }] })
    await make(null, 'POST', '/tasks', { title: hidden('tache'), personId: api.ids.member })
    const pathway = await make(null, 'POST', '/pathways', { name: hidden('parcours'), steps: [{ name: 'x' }] })
    await make(null, 'POST', `/pathways/${pathway.id}/follow-ups`, { personId: other })
    await make(null, 'POST', '/person-lists', { name: hidden('liste'), criteria: { status: 'membre' } })
    const questions = [{ title: 'q', type: 'text', required: false }]
    const draft = await make<Form>(null, 'POST', '/forms', { title: hidden('brouillon'), questions })
    const form = await make<Form>(null, 'POST', '/forms', { title: RUN, questions })
    await make(null, 'POST', `/forms/${form.id}/open`)
    await make(asOther, 'PUT', `/forms/${form.id}/response`, { revision: form.revision, answers: [{ questionId: form.questions[0].id, value: hidden('formulaire') }] })

    writes = [
      ...groups,
      ['PATCH', `/plans/${plan.id}/assignments/${assignments[0].id}`, { status: 'declined' }, 403],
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
    for (const table of ['team', 'serviceType', 'group', 'household', 'pathway', 'personList', 'customField'] as const) await (prisma[table] as typeof prisma.group).deleteMany({ where: { name: mine } })
    await api.stop()
  })

  it('ne reçoit rien de ce qui est réservé, ni à l’écran, ni dans ses données, ni dans son agenda', async () => {
    const read = async (path: string) => (await api.call('member', 'GET', path)).text
    const { data } = await api.call<{ token: string }>('member', 'POST', '/calendar/subscription')
    // The name of a team's tag is part of the team, which everybody sees: here it is the default one.
    for (const path of ['/bootstrap', '/me/data', '/organization', '/public-page', `/calendar/feed/${data.token}.ics`]) expect((await read(path)).match(/cache_[a-z]+/g), path).toBeNull()
    // The marks are really there: the admin gets them.
    expect((await api.call('admin', 'GET', '/bootstrap')).text).toContain(hidden('note'))
  })

  it('ne peut rien changer à la place d’un autre, même avec les bons ids', async () => {
    for (const [method, path, body, status] of writes) expect((await api.call('member', method, path, body)).status, `${method} ${path}`).toBe(status)
    // A body naming someone else is ignored: it is always for the signed-in person.
    const { data } = await api.call<{ personId: string }>('member', 'POST', '/unavailabilities', { personId: other, startDate: DAY, endDate: DAY })
    expect(data.personId).toBe(api.ids.member)
  })
})
