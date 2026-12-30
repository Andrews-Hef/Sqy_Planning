/**
 * Les parcours essentiels, par l'API construite et sur une base neuve, comme à la première installation :
 * migrations, premier administrateur, invitations, puis ce que font un admin et des membres, avec leurs droits.
 * Lancé par npm run test:base.
 */
import { randomBytes } from 'node:crypto'
import type { AccountLink, Announcement, AuthResponse, BootstrapData, CalendarEvent, Group, GroupJoinRequest, GroupMessage, HistoryData, Person, Plan, Registration } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { today } from '../calendar/rules'
import { ownDatabase, run, startBuiltApi } from './built-api'

const DAY = 86_400_000
const inDays = (days: number) => new Date(Date.now() + days * DAY)
const password = randomBytes(12).toString('base64url')

describe('parcours essentiels, API construite', () => {
  let database: Awaited<ReturnType<typeof ownDatabase>>
  let api: Awaited<ReturnType<typeof startBuiltApi>>
  let admin: string
  let member: { token: string; id: string }
  let other: { token: string; id: string }

  const load = (token: string) => api.ok<BootstrapData>(token, 'GET', '/bootstrap')
  const signIn = async (email: string) => (await api.ok<AuthResponse>(null, 'POST', '/auth/login', { email, password })).accessToken
  const refused = async (token: string | null, method: string, path: string, body?: unknown) => (await api.call(token, method, path, body)).status

  /** A fiche, its access and its password chosen from the invitation link, then a sign-in. */
  async function invite(firstName: string) {
    const email = `${firstName.toLowerCase()}@exemple.fr`
    const { id } = await api.ok<Person>(admin, 'POST', '/people', { firstName, lastName: 'Essai', gender: 'F', status: 'membre', tags: ['Accueil'], joinedAt: '2026-01-01' })
    const { link } = await api.ok<{ link: AccountLink }>(admin, 'POST', '/accounts', { personId: id, email, role: 'member' })
    await api.ok(null, 'POST', `/auth/links/${link.token}`, { password })
    expect((await api.call(null, 'POST', `/auth/links/${link.token}`, { password })).status, 'un lien ne sert qu’une fois').toBe(404)
    return { id, token: await signIn(email) }
  }

  beforeAll(async () => {
    database = await ownDatabase('parcours')
    run(database.url, 'prisma', ['migrate', 'deploy'])
    run(database.url, process.execPath, ['dist/cli/create-admin.js', 'admin@exemple.fr', 'Ada', 'Essai', '--genre', 'F'], { ADMIN_PASSWORD: password })
    api = await startBuiltApi(database.url)
    admin = await signIn('admin@exemple.fr')
    member = await invite('Mia')
    other = await invite('Olga')
  })
  afterAll(async () => {
    await api?.stop()
    await database?.drop()
  })

  it('connexion : refusée sans session ou avec un mauvais mot de passe', async () => {
    expect(await refused(null, 'GET', '/bootstrap')).toBe(401)
    expect(await refused('faux-jeton', 'GET', '/bootstrap')).toBe(401)
    expect(await refused(null, 'POST', '/auth/login', { email: 'mia@exemple.fr', password: 'mauvais-mot-de-passe' })).toBe(401)
    expect((await load(admin)).accounts).toHaveLength(3)
    expect(await load(member.token)).not.toHaveProperty('accounts')
  })

  it('célébration → affectation → réponse du membre', async () => {
    const { serviceTypes, teams } = await load(admin)
    const team = teams.find((t) => t.tag === 'Accueil')!
    const request = { serviceTypeId: serviceTypes[0].id, title: 'Célébration d’essai', date: inDays(7).toISOString() }
    expect(await refused(member.token, 'POST', '/plans', request)).toBe(403)
    const plan = await api.ok<Plan>(admin, 'POST', '/plans', request)

    const assignment = { personId: member.id, teamId: team.id, position: team.positions[0] }
    expect(await refused(member.token, 'POST', `/plans/${plan.id}/assignments`, assignment)).toBe(403)
    const { assignments } = await api.ok<Plan>(admin, 'POST', `/plans/${plan.id}/assignments`, assignment)
    expect(assignments).toMatchObject([{ personId: member.id, status: 'pending' }])

    const path = `/plans/${plan.id}/assignments/${assignments[0].id}`
    expect(await refused(other.token, 'PATCH', path, { status: 'declined' })).toBe(403)
    await api.ok(member.token, 'PATCH', path, { status: 'confirmed' })
    for (const token of [admin, member.token]) {
      expect((await load(token)).plans.find((p) => p.id === plan.id)?.assignments).toMatchObject([{ personId: member.id, status: 'confirmed' }])
    }
  })

  it('événement → inscription → liste d’attente → pointage', async () => {
    const request = { title: 'Repas d’essai', category: 'communaute', start: inDays(3).toISOString(), durationMin: 60, checkInEnabled: true, registration: { capacity: 2, maxPerSignup: 2, question: '' } }
    expect(await refused(member.token, 'POST', '/events', request)).toBe(403)
    const event = await api.ok<CalendarEvent>(admin, 'POST', '/events', request)

    const signUp = `/events/${event.id}/registrations`
    expect(await refused(member.token, 'POST', signUp, { seats: 3 })).toBe(400)
    const mine = await api.ok<Registration>(member.token, 'POST', signUp, { seats: 2 })
    expect(mine).toMatchObject({ personId: member.id, status: 'confirmed' })
    expect(await api.ok(other.token, 'POST', signUp, { seats: 1 })).toMatchObject({ personId: other.id, status: 'waitlist' })
    expect(await refused(other.token, 'DELETE', `/registrations/${mine.id}`)).toBe(403)
    expect((await load(member.token)).events.find((e) => e.id === event.id)?.registration).toMatchObject({ confirmedSeats: 2, waitlistSeats: 1 })

    const arrival = { personId: member.id, eventId: event.id, eventName: event.title, date: event.start }
    expect(await refused(member.token, 'POST', '/check-ins', arrival)).toBe(403)
    await api.ok(admin, 'POST', '/check-ins', arrival)
    const history = `/history/events/${event.id}`
    expect((await api.ok<Partial<HistoryData>>(admin, 'GET', history)).checkIns).toMatchObject([{ personId: member.id }])
    expect(await refused(member.token, 'GET', history)).toBe(403)
  })

  it('annonce proposée → acceptée → visible des autres membres', async () => {
    const announcement = await api.ok<Announcement>(member.token, 'POST', '/announcements', { title: 'Annonce d’essai', body: 'Texte inventé', contact: 'Mia', channels: ['portail'], startDate: today(), endDate: today(inDays(7)) })
    expect(announcement.status).toBe('pending')
    const seen = async () => (await load(other.token)).announcements.map((a) => a.id)
    expect(await seen()).toEqual([])

    const review = `/announcements/${announcement.id}/review`
    expect(await refused(member.token, 'POST', review, { status: 'accepted' })).toBe(403)
    await api.ok(admin, 'POST', review, { status: 'accepted' })
    expect(await seen()).toEqual([announcement.id])
  })

  it('groupe → demande → message', async () => {
    const request = { name: 'Groupe d’essai', category: 'maison', access: 'request' }
    expect(await refused(member.token, 'POST', '/groups', request)).toBe(403)
    const { id } = await api.ok<Group>(admin, 'POST', '/groups', request)
    const messages = `/groups/${id}/messages`
    expect(await refused(member.token, 'POST', `/groups/${id}/join`)).toBe(403)
    expect(await refused(member.token, 'POST', messages, { text: 'Trop tôt' })).toBe(403)

    const asked = await api.ok<GroupJoinRequest>(member.token, 'POST', `/groups/${id}/requests`, { message: 'Bonjour' })
    const review = `/groups/${id}/requests/${asked.id}/review`
    expect(await refused(member.token, 'POST', review, { status: 'accepted' })).toBe(403)
    await api.ok(admin, 'POST', review, { status: 'accepted' })

    await api.ok(member.token, 'POST', messages, { text: 'Merci !' })
    const read = async (token: string) => (await api.ok<{ groupMessages: GroupMessage[] }>(token, 'GET', messages)).groupMessages
    expect(await read(member.token)).toMatchObject([{ personId: member.id, text: 'Merci !' }])
    expect(await read(other.token)).toEqual([])
    expect(await refused(other.token, 'POST', messages, { text: 'Je n’en suis pas' })).toBe(403)
  })
})
