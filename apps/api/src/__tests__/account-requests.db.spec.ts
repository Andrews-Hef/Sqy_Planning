/**
 * Demandes de compte, de l'envoi à la décision, par les vraies routes et sur une vraie base.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run account-requests.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { Account, AccountRequestAcceptance, AuthResponse, BootstrapData, Person } from '@rassemble/shared'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PERMISSIONS } from '../access-roles/rules'
import { MAX_WAITING } from '../account-requests/rules'
import type { Organization } from '../generated/prisma/client'
import { startApi, type Who } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const INVALID = 'E-mail ou mot de passe incorrect'
const WAITING = 'attend encore la validation'
const DECIDED = 'Cette demande vient d’être traitée par un autre administrateur.'

describe.skipIf(!url)('demandes de compte, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let church: Organization
  const sent: string[] = []

  const newRequest = (over: object = {}) => {
    const id: string = randomUUID()
    const password: string = randomUUID()
    sent.push(id)
    return { id, firstName: 'Nouvelle', lastName: RUN, email: `${id}@exemple.fr`, phone: '00 00 00 00 01', message: 'Par une amie', password, ...over }
  }
  type Request = ReturnType<typeof newRequest>
  /** Without an account. */
  const ask = (body: object) => api.callAs<{ message?: string }>('', 'POST', '/account-requests', body)
  const login = (email: string, password: string) => api.callAs<AuthResponse & { message?: string }>('', 'POST', '/auth/login', { email, password })
  const asked = async (over: object = {}) => {
    const request = newRequest(over)
    expect(await ask(request)).toMatchObject({ status: 201, data: { received: true } })
    return request
  }
  const seenOf = ({ firstName, lastName, email, phone, message }: Request) => ({ firstName, lastName, email, phone, message })
  const fiche = async (id: string) => {
    const { firstName, lastName, email, phone } = await api.prisma.person.findUniqueOrThrow({ where: { id } })
    return { firstName, lastName, email, phone }
  }
  const acceptance = (request: Request, over: Partial<AccountRequestAcceptance> = {}) => {
    const id = randomUUID()
    sent.push(id)
    return { id, previous: seenOf(request), ...over }
  }
  const accept = (request: Request, body: object = acceptance(request), who: Who = 'admin') => api.call<{ account: Account; person: Person; message?: string }>(who, 'POST', `/account-requests/${request.id}/accept`, body)
  const reject = (request: Request, who: Who = 'admin') => api.call<{ message?: string }>(who, 'POST', `/account-requests/${request.id}/reject`, { previous: seenOf(request) })
  const setOpen = (acceptsAccountRequests: boolean) => api.prisma.organization.update({ where: { id: 1 }, data: { acceptsAccountRequests } })

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    church = await api.prisma.organization.findUniqueOrThrow({ where: { id: 1 } })
  })
  beforeEach(() => setOpen(true))
  afterAll(async () => {
    await api.prisma.organization.update({ where: { id: 1 }, data: church })
    await api.prisma.accountRequest.deleteMany({ where: { lastName: RUN } })
    await api.prisma.accessRole.deleteMany({ where: { name: RUN } })
    await api.prisma.creation.deleteMany({ where: { id: { in: sent } } })
    await api.stop()
  })

  it('fermées : la page le sait, l’envoi est refusé, rien n’est gardé', async () => {
    await setOpen(false)
    expect((await api.callAs('', 'GET', '/account-requests/settings')).data).toEqual({ enabled: false })
    const request = newRequest()
    expect(await ask(request)).toMatchObject({ status: 403, data: { message: 'Les demandes de compte ne sont pas ouvertes.' } })
    expect(await api.prisma.accountRequest.count({ where: { id: request.id } })).toBe(0)
    expect(Object.keys((await api.callAs<object>('', 'GET', '/organization')).data)).toEqual(['name', 'city'])

    expect(await api.call('member', 'PATCH', '/account-requests/settings', { enabled: true })).toMatchObject({ status: 403 })
    expect(await api.call('admin', 'PATCH', '/account-requests/settings', { enabled: true, previous: { enabled: false } })).toMatchObject({ status: 200, data: { enabled: true } })
    expect((await api.callAs('', 'GET', '/account-requests/settings')).data).toEqual({ enabled: true })
  })

  it('même réponse pour une adresse inconnue, celle d’un compte, d’une fiche ou d’une demande, qui reste la première', async () => {
    const { email: account } = await api.prisma.user.findUniqueOrThrow({ where: { personId: api.ids.member } })
    const known = `${RUN}-fiche@exemple.fr`
    await api.prisma.person.update({ where: { id: await api.newPerson() }, data: { email: known } })
    const first = await asked()
    const second = newRequest({ email: first.email.toUpperCase(), firstName: 'Autre' })
    const answers = await Promise.all([newRequest(), newRequest({ email: account }), newRequest({ email: known }), second].map(ask))
    for (const answer of answers) expect(answer).toEqual({ status: 201, text: '{"received":true}', data: { received: true } })
    expect(await api.prisma.accountRequest.findMany({ where: { email: first.email } })).toMatchObject([{ id: first.id, firstName: 'Nouvelle' }])
    expect(await login(first.email, first.password)).toMatchObject({ status: 401, text: expect.stringContaining(WAITING) })
    expect(await login(first.email, second.password)).toMatchObject({ status: 401, data: { message: INVALID } })
  })

  it('une demande au nom de quelqu’un ne dit pas, à la connexion, s’il a un compte', async () => {
    const { email } = await api.prisma.user.findUniqueOrThrow({ where: { personId: api.ids.admin } })
    const answers = []
    for (const request of [newRequest({ email }), newRequest()]) {
      await ask(request)
      answers.push(await login(request.email, request.password), await login(request.email, 'faux-mot-de-passe'))
    }
    expect(answers.slice(0, 2)).toEqual(answers.slice(2))
    expect(answers[0].text).toContain(WAITING)
  })

  it('renvoyée après une coupure : une seule demande ; rien ne garde le mot de passe en clair', async () => {
    const request = newRequest()
    const answers = await Promise.all([ask(request), ask(request), ask({ ...request, password: randomUUID() })])
    expect(new Set(answers.map((a) => a.status))).toEqual(new Set([201]))
    const row = await api.prisma.accountRequest.findUniqueOrThrow({ where: { id: request.id } })
    expect(row.passwordHash).toMatch(/^\$argon2/)
  })

  it('champs refusés : mot de passe court, adresse invalide, nom vide, champ en trop', async () => {
    for (const over of [{ password: 'court' }, { email: 'pas-une-adresse' }, { firstName: '  ' }, { role: 'admin' }, { phone: 'aucun' }]) expect((await ask(newRequest(over))).status, JSON.stringify(over)).toBe(400)
  })

  it('acceptée : une fiche « visiteur », un compte membre sans rôle, et la connexion marche', async () => {
    const request = await asked()
    expect(await login(request.email, request.password)).toMatchObject({ status: 401 })
    const body = acceptance(request)
    const { status, data, text } = await accept(request, body)
    expect(status, text).toBe(201)
    expect(data.person).toMatchObject({ firstName: 'Nouvelle', lastName: RUN, email: request.email, phone: request.phone, status: 'visiteur' })
    expect(data.account).toMatchObject({ id: body.id, personId: data.person.id, role: 'member', accessRoleIds: [], seesDonations: false, seesPastoral: false, status: 'active' })
    expect(await api.prisma.accountRequest.count({ where: { id: request.id } })).toBe(0)
    expect(await login(request.email, request.password)).toMatchObject({ status: 200, data: { user: { role: 'member', personId: data.person.id } } })

    await api.journalWritten()
    const admin = await api.prisma.user.findUniqueOrThrow({ where: { personId: api.ids.admin } })
    expect(await api.prisma.journalEntry.findMany({ where: { authorId: admin.id, objectId: body.id } })).toMatchObject([{ action: 'create', type: 'account' }])
  })

  it('reliée à une fiche : elle ne change pas, et il ne se crée rien d’autre', async () => {
    const personId = await api.newPerson('Connue')
    const before = await fiche(personId)
    const request = await asked()
    const count = await api.prisma.person.count()
    expect(await accept(request, acceptance(request, { personId, previous: { ...seenOf(request), person: before } }))).toMatchObject({ status: 201, data: { account: { personId, email: request.email } } })
    expect(await fiche(personId)).toEqual(before)
    expect(await api.prisma.person.count()).toBe(count)
  })

  it('tout ou rien : fiche qui a un compte, fiche changée, adresse prise, fiche supprimée', async () => {
    const request = await asked()
    const count = await api.prisma.person.count()
    const taken = acceptance(request, { personId: api.ids.member, previous: { ...seenOf(request), person: await fiche(api.ids.member) } })
    expect(await accept(request, taken)).toMatchObject({ status: 409, data: { message: 'Cette personne a déjà un accès' } })

    const personId = await api.newPerson('Connue')
    const person = await fiche(personId)
    await api.prisma.person.update({ where: { id: personId }, data: { phone: '00 00 00 00 09' } })
    expect(await accept(request, acceptance(request, { personId, previous: { ...seenOf(request), person } }))).toMatchObject({ status: 409, text: expect.stringContaining('a changé depuis') })
    expect(await accept(request, acceptance(request, { personId: randomUUID() }))).toMatchObject({ status: 409, text: expect.stringContaining('la personne choisie n’existe plus') })

    const { email } = await api.prisma.user.findUniqueOrThrow({ where: { personId: api.ids.member } })
    const stolen = (await api.prisma.accountRequest.findUnique({ where: { email } })) ?? (await asked({ email }), await api.prisma.accountRequest.findUniqueOrThrow({ where: { email } }))
    expect(await accept({ ...stolen, password: randomUUID() })).toMatchObject({ status: 409, data: { message: 'Cette adresse e-mail est déjà utilisée par un autre compte' } })

    expect(await api.prisma.person.count()).toBe(count + 1)
    expect(await api.prisma.accountRequest.count({ where: { id: { in: [request.id, stolen.id] } } })).toBe(2)
  })

  it('refusée : la demande et le mot de passe sont effacés, et la personne peut redemander', async () => {
    const request = await asked()
    expect(await reject(request)).toMatchObject({ status: 200 })
    expect(await api.prisma.accountRequest.count({ where: { email: request.email } })).toBe(0)
    expect(await login(request.email, request.password)).toMatchObject({ status: 401, data: { message: INVALID } })
    await asked({ email: request.email })
  })

  it('deux décisions au même instant : une seule passe', async () => {
    const otherAdmin = await api.signIn(await api.newPerson(), 'admin')
    for (let round = 0; round < 4; round++) {
      const request = await asked()
      const other = { previous: seenOf(request) }
      const answers = await Promise.all([accept(request), round % 2 ? api.callAs<{ message?: string }>(otherAdmin, 'POST', `/account-requests/${request.id}/reject`, other) : api.callAs<{ message?: string }>(otherAdmin, 'POST', `/account-requests/${request.id}/accept`, acceptance(request))])
      const [won, lost] = answers.toSorted((a, b) => a.status - b.status)
      expect(won.status).toBeLessThan(300)
      expect(lost).toMatchObject({ status: 409, data: { message: DECIDED } })
      expect(await api.prisma.user.count({ where: { email: request.email } })).toBe(answers[0].status === 201 || round % 2 === 0 ? 1 : 0)
    }

    // Two requests for the same fiche.
    const personId = await api.newPerson('Connue')
    const person = await fiche(personId)
    const requests = [await asked(), await asked()]
    const answers = await Promise.all(requests.map((r) => accept(r, acceptance(r, { personId, previous: { ...seenOf(r), person } }))))
    expect(answers.map((a) => a.status).sort()).toEqual([201, 409])
  })

  it('un membre ou un délégué, même avec tous les droits, ne voit ni ne décide rien', async () => {
    const request = await asked()
    const personId = await api.newPerson('Délégué')
    const token = await api.signIn(personId, 'member')
    await api.prisma.user.update({ where: { personId }, data: { accessRoles: { create: { name: RUN, permissions: [...PERMISSIONS] } } } })
    for (const action of ['accept', 'reject']) expect((await api.callAs(token, 'POST', `/account-requests/${request.id}/${action}`, acceptance(request))).status).toBe(403)
    expect((await accept(request, undefined, 'member')).status).toBe(403)
    const { data, text } = await api.callAs<BootstrapData>(token, 'GET', '/bootstrap')
    expect(text).not.toContain(request.email)
    expect(data).not.toHaveProperty('accountRequests')
    expect(data).not.toHaveProperty('accountRequestSettings')

    const admin = await api.call<BootstrapData>('admin', 'GET', '/bootstrap')
    expect(admin.data.accountRequests).toContainEqual({ ...seenOf(request), id: request.id, createdAt: expect.any(String) })
    expect(admin.data.accountRequestSettings).toEqual({ enabled: true })
    expect(admin.text).not.toContain('argon2')
  })

  it('nombre de demandes en attente limité, avec le même refus pour toutes les adresses', async () => {
    const waiting = await api.prisma.accountRequest.count()
    await api.prisma.accountRequest.createMany({ data: Array.from({ length: MAX_WAITING - waiting }, () => ({ firstName: 'Attente', lastName: RUN, email: `${randomUUID()}@exemple.fr`, passwordHash: 'x' })) })
    const { email } = await api.prisma.user.findUniqueOrThrow({ where: { personId: api.ids.member } })
    const known = await api.prisma.accountRequest.findFirstOrThrow({ where: { firstName: 'Attente', lastName: RUN } })
    const answers = [await ask(newRequest()), await ask(newRequest({ email })), await ask(newRequest({ email: known.email }))]
    for (const answer of answers) expect(answer).toEqual(answers[0])
    expect(answers[0]).toMatchObject({ status: 409, text: expect.stringContaining('Trop de demandes attendent') })
    await api.prisma.accountRequest.deleteMany({ where: { firstName: 'Attente', lastName: RUN } })
  })

  it('dix envois par minute pour une même adresse', async () => {
    const { email } = newRequest()
    const statuses = []
    for (let i = 0; i < 11; i++) statuses.push((await ask({ email })).status)
    expect(statuses).toEqual([...Array(10).fill(400), 429])
  })
})
