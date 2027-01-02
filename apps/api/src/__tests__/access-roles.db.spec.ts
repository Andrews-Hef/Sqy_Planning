/** Rôles délégués, affectations et révocation des sessions par les vraies routes, avec la base migrée. */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import { JwtService } from '@nestjs/jwt'
import type { AccessRole, Account, AuthResponse, AuthUser, BootstrapData, Permission, PlanProposal, Unavailability } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PERMISSIONS } from '../access-roles/rules'
import { saveAdmin } from '../cli/admin'
import { YEAR } from './future'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-roles-${randomUUID().slice(0, 8)}`

describe.skipIf(!url)('rôles délégués, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  const sent: string[] = []
  const call = <T = unknown>(method: string, path: string, body?: unknown) => api.call<T>('admin', method, path, body)
  const makeRole = async (permissions: Permission[] = ['songs']) => {
    const id = randomUUID()
    sent.push(id)
    const answer = await call<AccessRole>('POST', '/access-roles', { id, name: `${RUN} ${sent.length}`, permissions })
    expect(answer.status, answer.text).toBe(201)
    return answer.data
  }
  const tokenFor = async (id: string, refresh = false) => {
    const { tokenVersion } = await api.prisma.user.findUniqueOrThrow({ where: { id } })
    return new JwtService().signAsync({ sub: id, ver: tokenVersion }, { secret: process.env[refresh ? 'JWT_REFRESH_SECRET' : 'JWT_ACCESS_SECRET'] })
  }
  const newAccount = async (role: 'member' | 'admin' = 'member') => {
    const personId = await api.newPerson()
    const token = await api.signIn(personId, role)
    const { id } = await api.prisma.user.findUniqueOrThrow({ where: { personId } })
    return { id, token }
  }
  const assign = (id: string, accessRoleIds: string[], previous: string[] = []) => call<Account>('PUT', `/accounts/${id}/access-roles`, { accessRoleIds, previous: { accessRoleIds: previous } })
  const version = async (id: string) => (await api.prisma.user.findUniqueOrThrow({ where: { id } })).tokenVersion
  const me = (token: string) => api.callAs<AuthUser>(token, 'GET', '/auth/me')

  beforeAll(async () => { api = await startApi(url!, RUN) })
  afterAll(async () => {
    await api.prisma.eventRequest.deleteMany({ where: { title: { startsWith: RUN } } })
    await api.prisma.calendarEvent.deleteMany({ where: { title: { startsWith: RUN } } })
    await api.prisma.plan.deleteMany({ where: { title: { startsWith: RUN } } })
    await api.prisma.team.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.prisma.serviceType.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.prisma.household.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.prisma.accessRole.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.prisma.creation.deleteMany({ where: { id: { in: sent } } })
    await api.stop()
  })

  it('noms et permissions validés, nom unique, rôle créé sans aucun compte', async () => {
    const good = { name: `${RUN} validation`, permissions: ['songs'] }
    for (const bad of [
      { name: '    ' }, { name: 'deux\nlignes' }, { name: 'x'.repeat(101) },
      { permissions: [] }, { permissions: ['songs', 'songs'] }, { permissions: ['giving'] }, { permissions: null },
    ]) expect((await call('POST', '/access-roles', { ...good, ...bad })).status).toBe(400)
    expect((await call('POST', '/access-roles', good)).status).toBe(201)
    expect((await call('POST', '/access-roles', good)).status).toBe(409)
    const row = await api.prisma.accessRole.findUniqueOrThrow({ where: { name: good.name }, select: { users: true } })
    expect(row.users).toEqual([])
  })

  it('roles cumulables, sessions révoquées au changement, droits privés et aucun accès aux réglages', async () => {
    const a = await makeRole(['songs', 'teams'])
    const b = await makeRole(['songs', 'planning'])
    const member = await newAccount()
    const refreshBefore = await tokenFor(member.id, true)
    expect(await assign(member.id, [b.id, a.id])).toMatchObject({ status: 200, data: { accessRoleIds: [a.id, b.id].sort() } })
    expect(await me(member.token)).toMatchObject({ status: 401 })
    expect(await call('POST', '/auth/refresh', { refreshToken: refreshBefore })).toMatchObject({ status: 401 })
    expect(await version(member.id)).toBe(1)
    // Same list, even in a different order or retried with its original previous value.
    expect(await assign(member.id, [a.id, b.id])).toMatchObject({ status: 200 })
    const currentRefresh = await tokenFor(member.id, true)
    const refreshed = await call<AuthResponse>('POST', '/auth/refresh', { refreshToken: currentRefresh })
    expect(refreshed.status, refreshed.text).toBe(200)
    expect(refreshed.data.user.permissions?.sort()).toEqual(['planning', 'songs', 'teams'])
    const token = refreshed.data.accessToken
    expect((await me(token)).data.permissions?.sort()).toEqual(['planning', 'songs', 'teams'])
    const boot = await api.callAs<Record<string, unknown>>(token, 'GET', '/bootstrap')
    expect(boot.status, boot.text).toBe(200)
    expect(boot.data.accounts).toBeUndefined()
    expect(boot.data.accessRoles).toBeUndefined()
    expect(boot.data.donations).toEqual([])
    expect(await version(member.id)).toBe(1)
    expect((await api.callAs(token, 'POST', '/access-roles', { name: RUN, permissions: [...PERMISSIONS] })).status).toBe(403)
    expect((await api.callAs(token, 'PUT', `/accounts/${member.id}/access-roles`, { accessRoleIds: [a.id], previous: { accessRoleIds: [a.id, b.id] } })).status).toBe(403)
    expect((await api.callAs(token, 'DELETE', `/access-roles/${a.id}`)).status).toBe(403)
    expect((await call('DELETE', `/access-roles/${a.id}`)).status).toBe(409)
    expect((await call('PATCH', `/access-roles/${a.id}`, { name: b.name, permissions: ['forms'] })).status).toBe(409)
    expect(await version(member.id)).toBe(1)
    expect((await me(token)).data.permissions?.sort()).toEqual(['planning', 'songs', 'teams'])
    expect(await call('PATCH', `/accounts/${member.id}`, {})).toMatchObject({ status: 200, data: { accessRoleIds: [a.id, b.id].sort() } })
    expect((await call('PATCH', `/access-roles/${a.id}`, { name: `${a.name} renommé`, permissions: ['teams', 'songs'], previous: { permissions: ['songs', 'teams'] } })).status).toBe(200)
    expect(await me(token)).toMatchObject({ status: 200 })
    expect(await version(member.id)).toBe(1)
    // Other members holding the same role lose their sessions, too. Unaffected accounts stay connected.
    const another = await newAccount()
    const unaffected = await newAccount()
    await assign(another.id, [a.id])
    const anotherToken = await tokenFor(another.id)
    expect((await call('PATCH', `/access-roles/${a.id}`, { permissions: ['attendance'], previous: { permissions: ['teams', 'songs'] } })).status).toBe(200)
    expect(await me(token)).toMatchObject({ status: 401 })
    expect(await me(anotherToken)).toMatchObject({ status: 401 })
    expect(await me(unaffected.token)).toMatchObject({ status: 200 })
    expect((await me(await tokenFor(member.id))).data.permissions?.sort()).toEqual(['attendance', 'planning', 'songs'])
    expect(await assign(member.id, [], [a.id, b.id])).toMatchObject({ status: 200, data: { accessRoleIds: [] } })
    expect(await assign(another.id, [], [a.id])).toMatchObject({ status: 200 })
    expect((await call('DELETE', `/access-roles/${a.id}`)).status).toBe(204)
  })

  it('accès créé avec ses rôles, ou pas créé du tout', async () => {
    const [a, b] = [await makeRole(['songs']), await makeRole(['songs', 'stats'])]
    const create = async (input: object, token?: string) => {
      const personId = await api.newPerson()
      const body = { personId, email: `${personId}@exemple.fr`, role: 'member', ...input }
      const answer = token ? await api.callAs<{ account: Account; link: { token: string } }>(token, 'POST', '/accounts', body) : await call<{ account: Account; link: { token: string } }>('POST', '/accounts', body)
      return { answer, created: await api.prisma.user.count({ where: { personId } }) }
    }
    const { answer } = await create({ accessRoleIds: [b.id, a.id] })
    expect(answer).toMatchObject({ status: 201, data: { account: { status: 'invited', accessRoleIds: [a.id, b.id].sort() } } })
    // Still invited: its roles can already change, and its link keeps working.
    expect(await assign(answer.data.account.id, [b.id], [a.id, b.id])).toMatchObject({ status: 200, data: { status: 'invited', accessRoleIds: [b.id] } })
    expect((await call('GET', `/auth/links/${answer.data.link.token}`)).status).toBe(200)
    expect(await create({})).toMatchObject({ answer: { status: 201, data: { account: { accessRoleIds: [] } } } })

    expect(await create({ accessRoleIds: [a.id, randomUUID()] })).toMatchObject({ answer: { status: 409, data: { message: expect.stringContaining('n’existe plus') } }, created: 0 })
    expect(await create({ role: 'admin', accessRoleIds: [a.id] })).toMatchObject({ answer: { status: 400 }, created: 0 })
    expect(await create({ accessRoleIds: [a.id, a.id] })).toMatchObject({ answer: { status: 400 }, created: 0 })
    expect(await create({ accessRoleIds: null })).toMatchObject({ answer: { status: 400 }, created: 0 })
    // Every delegable right at once still gives no say on accesses.
    const delegate = await newAccount()
    await assign(delegate.id, [(await makeRole([...PERMISSIONS])).id])
    expect(await create({ accessRoleIds: [a.id] }, await tokenFor(delegate.id))).toMatchObject({ answer: { status: 403 }, created: 0 })
  })

  it('sépare les données et opérations de chaque domaine, même avec plusieurs rôles', async () => {
    const { id } = await newAccount()
    const first = await makeRole(['stats'])
    const second = await makeRole(['people'])
    const note = randomUUID()
    await api.prisma.person.update({ where: { id: api.ids.member }, data: { notes: note } })
    expect((await assign(id, [first.id])).status).toBe(200)
    const stats = await tokenFor(id)
    const path = `/people/${api.ids.member}`
    expect((await api.callAs(stats, 'GET', '/stats?from=2025-01-01&to=2025-01-31')).status).toBe(200)
    expect((await api.callAs(stats, 'GET', '/bootstrap')).text).not.toContain(note)
    expect((await api.callAs(stats, 'PATCH', path, { firstName: 'Test' })).status).toBe(403)
    expect((await assign(id, [first.id, second.id], [first.id])).status).toBe(200)
    const both = await tokenFor(id)
    expect((await api.callAs(both, 'GET', '/stats?from=2025-01-01&to=2025-01-31')).status).toBe(200)
    const bootstrap = await api.callAs(both, 'GET', '/bootstrap')
    expect(bootstrap.text).toContain(note)
    expect(bootstrap.data).toMatchObject({ permissions: ['people', 'stats'] })
    for (const key of ['accounts', 'accessRoles', 'households', 'customValues', 'tasks', 'pathways', 'headcounts']) {
      expect(bootstrap.data).not.toHaveProperty(key)
    }
    expect((await api.callAs(both, 'PATCH', path, { firstName: 'Test' })).status).toBe(200)
    for (const [method, target] of [['DELETE', path], ['GET', path + '/data'], ['GET', '/people/export'], ['POST', '/songs'], ['GET', '/history/plans'], ['POST', '/check-ins']]) {
      expect((await api.callAs(both, method, target)).status, target).toBe(403)
    }
    expect((await assign(id, [first.id], [first.id, second.id])).status).toBe(200)
    expect((await api.callAs(both, 'GET', '/bootstrap')).status).toBe(401)
    expect((await api.callAs(await tokenFor(id), 'GET', '/bootstrap')).text).not.toContain(note)
  })

  it('seuls les comptes membres portent un rôle, et jamais de rôle conservé après une promotion', async () => {
    const role = await makeRole([...PERMISSIONS])
    const admin = await newAccount('admin')
    const member = await newAccount()
    const actor = await api.prisma.user.findUniqueOrThrow({ where: { personId: api.ids.admin } })
    expect((await assign(actor.id, [role.id])).status).toBe(400)
    expect((await assign(admin.id, [role.id])).status).toBe(400)
    expect((await assign(member.id, [role.id])).status).toBe(200)
    const held = await tokenFor(member.id)
    // Even the role with every delegable permission keeps account management and sensitive routes private.
    expect((await api.callAs(held, 'POST', '/accounts', {})).status).toBe(403)
    expect((await api.callAs(held, 'GET', '/journal')).status).toBe(403)
    expect((await api.callAs(held, 'GET', '/history/donations')).status).toBe(403)
    expect(await call('PATCH', `/accounts/${member.id}`, { role: 'admin' })).toMatchObject({ status: 200, data: { role: 'admin', accessRoleIds: [] } })
    expect(await me(held)).toMatchObject({ status: 401 })
    expect(await call('PATCH', `/accounts/${member.id}`, { role: 'member' })).toMatchObject({ status: 200, data: { role: 'member', accessRoleIds: [] } })
    expect(await version(member.id)).toBe(3)
  })

  it('dons : donnés compte par compte, aux administrateurs aussi, et retirés tout de suite', async () => {
    const member = await newAccount()
    const PATH = `/accounts/${member.id}/donations`
    const reads = async () => (await api.callAs(await tokenFor(member.id), 'GET', '/history/donations')).status
    const fiche = async (id: string) => (await api.callAs<{ dons: unknown }>(await tokenFor(member.id), 'GET', `/people/${id}/data`)).data.dons
    expect(await reads()).toBe(403)
    expect((await api.callAs(await tokenFor(member.id), 'PUT', PATH, { seesDonations: true })).status).toBe(403)
    expect((await call('PUT', PATH, { seesDonations: 'oui' })).status).toBe(400)
    expect(await call('PUT', PATH, { seesDonations: true })).toMatchObject({ status: 200, data: { seesDonations: true, role: 'member' } })
    expect(await reads()).toBe(200)
    expect((await me(await tokenFor(member.id))).data.permissions).toEqual(['giving'])
    // Changing the base role takes it back: an admin has to be given it.
    expect(await call('PATCH', `/accounts/${member.id}`, { role: 'admin' })).toMatchObject({ status: 200, data: { seesDonations: false } })
    expect(await reads()).toBe(403)
    expect(await fiche(api.ids.admin)).toBeTypeOf('string')
    await call('PUT', PATH, { seesDonations: true })
    expect(await reads()).toBe(200)
    expect(await fiche(api.ids.admin)).toEqual([])
    await call('PATCH', `/accounts/${member.id}`, { role: 'member' })
    expect((await me(await tokenFor(member.id))).data.permissions ?? []).toEqual([])
  })

  it('promu par la commande create-admin, un compte perd aussi ses rôles délégués', async () => {
    const role = await makeRole(['songs'])
    const member = await newAccount()
    await assign(member.id, [role.id])
    const held = await tokenFor(member.id)
    const { email } = await api.prisma.user.findUniqueOrThrow({ where: { id: member.id } })
    expect(await saveAdmin(api.prisma, { email, firstName: 'Test', lastName: RUN, gender: 'F' }, randomUUID())).toBe('promoted')
    expect(await me(held)).toMatchObject({ status: 401 })
    expect(await api.prisma.user.findUnique({ where: { id: member.id }, include: { accessRoles: true } })).toMatchObject({ role: 'admin', accessRoles: [] })
    // A role left on an admin could be neither withdrawn nor deleted.
    expect((await call('DELETE', `/access-roles/${role.id}`)).status).toBe(204)
  })

  it('le planning consulte les indisponibilités des autres sans pouvoir les écrire', async () => {
    const role = await makeRole(['planning'])
    const member = await newAccount()
    await assign(member.id, [role.id])
    const token = await tokenFor(member.id)
    const delegated = <T>(method: string, route: string, body?: unknown) => api.callAs<T>(token, method, route, body)
    const days = { startDate: `${YEAR}-03-01`, endDate: `${YEAR}-03-02` }
    const theirs = await api.prisma.unavailability.create({ data: { personId: api.ids.member, startDate: new Date(days.startDate), endDate: new Date(days.endDate), reason: RUN } })
    const { unavailabilities } = (await delegated<BootstrapData>('GET', '/bootstrap')).data
    expect(unavailabilities).toContainEqual(expect.objectContaining({ id: theirs.id, reason: RUN }))
    expect((await delegated('DELETE', `/unavailabilities/${theirs.id}`)).status).toBe(403)
    expect(await api.prisma.unavailability.count({ where: { id: theirs.id } })).toBe(1)
    // As for any member, whoever is named in the request: their own.
    const own = await delegated<Unavailability>('POST', '/unavailabilities', { ...days, personId: api.ids.member })
    expect(own.status).toBe(201)
    expect(own.data.personId).not.toBe(api.ids.member)
    expect((await delegated('DELETE', `/unavailabilities/${own.data.id}`)).status).toBe(204)
  })

  it('l’agenda ne révèle les pointages qu’avec le droit des présences et les identifiants des plans et événements restent distincts', async () => {
    const events = await makeRole(['events'])
    const planning = await makeRole(['planning'])
    const attendance = await makeRole(['attendance'])
    const member = await newAccount()
    await assign(member.id, [events.id])
    const eventsToken = await tokenFor(member.id)
    const asEvents = (method: string, route: string, body?: unknown) => api.callAs(eventsToken, method, route, body)
    const type = await api.prisma.serviceType.create({ data: { name: RUN, defaultTime: '10:00' } })
    const eventData = { title: RUN, category: 'communaute' as const, start: new Date('2020-02-02T10:00:00Z'), durationMin: 60, checkInEnabled: true }
    // Existence hors du registre temporaire des créations (données anciennes).
    const event = await api.prisma.calendarEvent.create({ data: eventData })
    const plan = await api.prisma.plan.create({ data: { title: RUN, serviceTypeId: type.id, date: event.start } })
    const registration = await api.prisma.registration.create({ data: { eventId: event.id, personId: api.ids.admin, seats: 1, answer: 'Préférence repas' } })
    const checkIn = await api.prisma.checkIn.create({ data: { eventId: event.id, personId: api.ids.admin, date: event.start, eventName: RUN } })
    await api.prisma.headcount.create({ data: { eventId: event.id, total: 14 } })
    const orphan = await api.prisma.checkIn.create({ data: { eventId: randomUUID(), personId: api.ids.admin, date: event.start, eventName: RUN } })
    expect(await asEvents('GET', `/history/events/${event.id}`)).toMatchObject({ status: 200, data: { registrations: [{ id: registration.id }] } })
    expect((await asEvents('GET', `/history/events/${event.id}`)).data).not.toHaveProperty('checkIns')
    expect((await asEvents('POST', '/events', { ...eventData, id: plan.id })).status).toBe(409)
    expect((await asEvents('POST', '/events', { ...eventData, id: orphan.eventId })).status).toBe(409)
    const request = await api.prisma.eventRequest.create({ data: { title: RUN, start: event.start, durationMin: 60, authorId: api.ids.admin } })
    expect((await asEvents('POST', `/event-requests/${request.id}/accept`, { ...eventData, id: plan.id })).status).toBe(409)
    expect(await api.prisma.eventRequest.findUnique({ where: { id: request.id } })).toMatchObject({ status: 'pending', eventId: null })
    expect((await asEvents('PATCH', `/events/${event.id}`, { id: plan.id })).status).toBe(200)
    expect(await api.prisma.calendarEvent.count({ where: { id: plan.id } })).toBe(0)
    expect((await asEvents('DELETE', `/events/${event.id}`)).status).toBe(403)
    await assign(member.id, [planning.id], [events.id])
    const planningToken = await tokenFor(member.id)
    const asPlanning = (method: string, route: string, body?: unknown) => api.callAs(planningToken, method, route, body)
    const planData = { serviceTypeId: type.id, title: RUN, date: event.start }
    expect((await asPlanning('POST', '/plans', { ...planData, id: event.id })).status).toBe(409)
    expect((await asPlanning('POST', '/plans', { ...planData, id: orphan.eventId })).status).toBe(409)
    expect((await asPlanning('PATCH', `/plans/${plan.id}`, { id: event.id })).status).toBe(200)
    expect(await api.prisma.plan.count({ where: { id: event.id } })).toBe(0)
    await assign(member.id, [events.id, planning.id, attendance.id], [planning.id])
    const all = await tokenFor(member.id)
    const id = randomUUID()
    sent.push(id)
    const collision = await Promise.all([
      api.callAs(all, 'POST', '/events', { ...eventData, id }),
      api.callAs(all, 'POST', '/plans', { ...planData, id }),
    ])
    expect(collision.map((r) => r.status).sort()).toEqual([201, 409])
    expect(await api.callAs(all, 'GET', `/history/events/${event.id}`)).toMatchObject({ status: 200, data: { registrations: [{ id: registration.id }], checkIns: [{ id: checkIn.id }] } })
    expect(await api.prisma.headcount.count({ where: { eventId: event.id } })).toBe(1)
  })

  it('un responsable des équipes et du planning ne peut découvrir une étiquette privée ou utiliser les liens de foyer', async () => {
    const role = await makeRole(['teams', 'planning'])
    const member = await newAccount()
    await assign(member.id, [role.id])
    const token = await tokenFor(member.id)
    const delegated = (method: string, route: string, body?: unknown) => api.callAs<PlanProposal>(token, method, route, body)
    const tag = `${RUN} bénévoles`
    const secret = `${RUN} privée`
    const type = await api.prisma.serviceType.create({ data: { name: RUN, defaultTime: '10:00' } })
    const a = await api.newPerson('Ada')
    const z = await api.newPerson('Zoé')
    const relative = await api.newPerson('Parent')
    await api.prisma.person.update({ where: { id: a }, data: { tags: [tag, secret] } })
    await api.prisma.person.update({ where: { id: z }, data: { tags: [tag] } })
    const teamData = { name: RUN, tag, positions: ['Accueil'], serviceTypeIds: [type.id] }
    const allowed = await call<{ id: string }>('POST', '/teams', teamData)
    expect(allowed.status).toBe(201)
    const teamId = allowed.data.id
    const create = { name: RUN, positions: [], serviceTypeIds: [] }
    expect((await delegated('POST', '/teams', { ...create, tag: secret })).status).toBe(403)
    expect((await delegated('POST', '/teams', { ...create, name: secret })).status).toBe(403)
    expect((await delegated('POST', '/teams', { ...create, tag })).status).toBe(201)
    expect((await delegated('PATCH', `/teams/${teamId}`, { tag: secret })).status).toBe(403)
    expect((await delegated('PATCH', `/teams/${teamId}`, { tag: '', name: secret })).status).toBe(403)
    expect((await delegated('PATCH', `/teams/${teamId}`, { name: `${RUN} renommée` })).status).toBe(200)
    expect(await api.prisma.team.findUnique({ where: { id: teamId } })).toMatchObject({ tag })
    const date = new Date(Date.now() + 2 * 86_400_000)
    const plan = await api.prisma.plan.create({ data: { serviceTypeId: type.id, title: RUN, date } })
    const other = await api.prisma.plan.create({ data: { serviceTypeId: type.id, title: RUN, date } })
    await api.prisma.assignment.create({ data: { planId: other.id, personId: relative, teamId, position: 'Accueil' } })
    await api.prisma.household.create({ data: { name: RUN, members: { create: [{ personId: z, role: 'adulte' }, { personId: relative, role: 'adulte' }] } } })
    await api.prisma.servicePreference.create({ data: { personId: z, withHousehold: true } })
    const route = `/plans/${plan.id}/proposal`
    expect(await call<PlanProposal>('GET', route)).toMatchObject({ status: 200, data: { lines: [{ personId: z, withHousehold: 'serving' }] } })
    const proposal = await delegated('GET', route)
    expect(proposal).toMatchObject({ status: 200, data: { lines: [{ personId: a }] } })
    expect(proposal.text).not.toContain('withHousehold')
    expect((await delegated('POST', route, { assignments: [{ personId: a, teamId, position: 'Accueil' }] })).status).toBe(201)
    expect((await delegated('PUT', `/service-preferences/${z}`, { serviceTypeIds: [], withHousehold: false })).status).toBe(403)
    expect(await api.prisma.servicePreference.findUnique({ where: { personId: z } })).toMatchObject({ withHousehold: true })
  })

  it('liste remplacée avec vérification de la version précédente, sans modification partielle', async () => {
    const a = await makeRole(['songs'])
    const b = await makeRole(['teams'])
    const member = await newAccount()
    for (const body of [
      { accessRoleIds: [a.id] }, { accessRoleIds: [a.id, a.id], previous: { accessRoleIds: [] } },
      { accessRoleIds: [a.id], previous: {} }, { accessRoleIds: [a.id], previous: { accessRoleIds: null } },
    ]) expect((await call('PUT', `/accounts/${member.id}/access-roles`, body)).status).toBe(400)
    expect((await assign(member.id, [a.id, randomUUID()])).status).toBe(409)
    expect(await version(member.id)).toBe(0)
    const attempts = await Promise.all([assign(member.id, [a.id]), assign(member.id, [b.id])])
    expect(attempts.map(({ status }) => status).sort()).toEqual([200, 409])
    const winner = attempts.find(({ status }) => status === 200)!.data.accessRoleIds!
    expect(await assign(member.id, winner)).toMatchObject({ status: 200 })
    expect(await version(member.id)).toBe(1)
  })

  it('suppression et affectation croisées gardent un rôle valide, ou aucune affectation', async () => {
    const role = await makeRole(['songs'])
    const member = await newAccount()
    const answers = await Promise.all([assign(member.id, [role.id]), call('DELETE', `/access-roles/${role.id}`)])
    expect(answers.map(({ status }) => status)).toEqual(answers[0].status === 200 ? [200, 409] : [409, 204])
    const account = await api.prisma.user.findUniqueOrThrow({ where: { id: member.id }, include: { accessRoles: true } })
    expect(account.accessRoles.map(({ id }) => id)).toEqual(answers[0].status === 200 ? [role.id] : [])
  })

  it('changement des droits pendant une affectation : une affectation avec les droits à jour', async () => {
    const role = await makeRole(['songs'])
    const member = await newAccount()
    const answers = await Promise.all([assign(member.id, [role.id]), call('PATCH', `/access-roles/${role.id}`, { permissions: ['forms'], previous: { permissions: ['songs'] } })])
    expect(answers.map(({ status }) => status)).toEqual([200, 200])
    expect(await me(member.token)).toMatchObject({ status: 401 })
    expect((await me(await tokenFor(member.id))).data.permissions).toEqual(['forms'])
    expect([1, 2]).toContain(await version(member.id))
  })
})
