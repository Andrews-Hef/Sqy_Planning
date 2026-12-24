import 'reflect-metadata'
import { Logger, type CallHandler, type ExecutionContext, type Type } from '@nestjs/common'
import type { AuthUser } from '@rassemble/shared'
import { firstValueFrom, of, throwError } from 'rxjs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AccountsController } from '../accounts/accounts.controller'
import { AppModule } from '../app.module'
import { AuthController } from '../auth/auth.controller'
import { ROLES } from '../auth/decorators'
import { GroupsController } from '../groups/groups.controller'
import { JournalController, JournalService } from '../journal/journal.controller'
import { JournalInterceptor } from '../journal/journal.interceptor'
import { EXPORTS, JOURNALED, journalLine, NOT_JOURNALED, routeKey, routeOf, type Route } from '../journal/routes'
import { PeopleController } from '../people/people.controller'
import { PersonalDataController } from '../people/personal-data.controller'
import { createOnce } from '../common/once'
import type { PrismaService } from '../prisma/prisma.service'
import { PlansController } from '../services/plans.controller'
import { controllersOf } from './controllers'
import { creationTable } from './creations'

const admin: AuthUser = { id: 'u-admin', email: 'admin@exemple.fr', role: 'admin', personId: 'p-admin' }

const routesOf = (controller: Type): Route[] =>
  Object.getOwnPropertyNames(controller.prototype).flatMap((name) => routeOf(controller, controller.prototype[name]) ?? [])

const routes = controllersOf(AppModule).flatMap(routesOf)
const keys = (filter: (r: Route) => boolean) => new Set(routes.filter(filter).map((r) => routeKey(r.path)))
const written = keys((r) => r.method !== 'GET')

describe('routes de l’application', () => {
  it('trouve les vraies routes', () => {
    expect(routes).toContainEqual({ method: 'PATCH', path: 'plans/:id/items/:itemId' })
    expect(routes).toContainEqual({ method: 'GET', path: 'journal' })
    expect(written.size).toBeGreaterThan(30)
  })

  it('chaque route d’écriture a un type lisible, ou une exclusion écrite dans journal/routes.ts', () => {
    expect([...written].filter((key) => !(key in JOURNALED) && !(key in NOT_JOURNALED))).toEqual([])
  })

  it('aucune règle ne vise une route qui n’existe plus, ni à la fois écrite et exclue', () => {
    expect([...Object.keys(JOURNALED), ...Object.keys(NOT_JOURNALED)].filter((key) => !written.has(key))).toEqual([])
    const read = keys((r) => r.method === 'GET')
    expect(Object.keys(EXPORTS).filter((key) => !read.has(key))).toEqual([])
    expect(Object.keys(JOURNALED).filter((key) => key in NOT_JOURNALED)).toEqual([])
  })

  it('le journal se lit seulement, et par un admin', () => {
    expect(routes.filter((r) => r.path.startsWith('journal'))).toEqual([{ method: 'GET', path: 'journal' }])
    expect(Reflect.getMetadata(ROLES, JournalController)).toEqual(['admin'])
  })
})

describe('journalLine', () => {
  const line = (method: string, path: string, rest: Partial<Parameters<typeof journalLine>[1]> = {}) =>
    journalLine({ method, path }, { params: {}, body: undefined, result: undefined, user: admin, ...rest })

  it('consigne les réglages sans révéler les demandes privées ni leurs réponses', () => {
    const body = { title: 'Confidentiel', text: 'Confidentiel' }
    expect(line('PATCH', 'department-requests/settings', { body })).toEqual({ authorId: 'u-admin', type: 'requestSettings', action: 'update', objectId: null })
    for (const path of ['department-requests', 'department-requests/:id/withdraw', 'department-requests/parts/:id/decision']) {
      expect(line('POST', path, { body })).toBeNull()
    }
  })

  it('création, modification et suppression', () => {
    expect(line('POST', 'people', { result: { id: 'p-1', lastName: 'Secret' } })).toEqual({ authorId: 'u-admin', action: 'create', type: 'person', objectId: 'p-1' })
    expect(line('PATCH', 'people/:id', { params: { id: 'p-1' } })).toMatchObject({ action: 'update', type: 'person', objectId: 'p-1' })
    expect(line('DELETE', 'people/:id', { params: { id: 'p-1' } })).toMatchObject({ action: 'delete', type: 'person', objectId: 'p-1' })
  })

  it('un élément ajouté à un plan : son identifiant, pas celui du plan renvoyé', () => {
    const created = { params: { id: 'pl-1' }, body: { id: 'it-1', title: 'Secret' }, result: { id: 'pl-1' } }
    expect(line('POST', 'plans/:id/items', created)).toMatchObject({ action: 'create', type: 'planItem', objectId: 'it-1' })
    expect(line('POST', 'plans/:id/items', { ...created, body: {} })).toMatchObject({ objectId: null })
    expect(line('DELETE', 'plans/:id/items/:itemId', { params: { id: 'pl-1', itemId: 'it-1' } })).toMatchObject({ action: 'delete', objectId: 'it-1' })
    expect(line('POST', 'plans/:id/items/:itemId/move', { params: { id: 'pl-1', itemId: 'it-1' } })).toMatchObject({ action: 'update', objectId: 'it-1' })
  })

  it('un lien (membre d’un groupe ou d’un foyer) est une modification du parent', () => {
    const params = { id: 'g-1', personId: 'p-1' }
    expect(line('DELETE', 'groups/:id/members/:personId', { params })).toMatchObject({ action: 'update', type: 'group', objectId: 'g-1' })
    expect(line('POST', 'groups/:id/join', { params, result: { id: 'g-1' } })).toMatchObject({ action: 'update', type: 'group', objectId: 'g-1' })
    expect(line('POST', 'households/:id/members', { params })).toMatchObject({ action: 'update', type: 'household', objectId: 'g-1' })
  })

  it('rôle créé ou affecté : seulement son identifiant ou celui du compte', () => {
    expect(line('POST', 'access-roles', { result: { id: 'r-1', permissions: ['songs'] } })).toMatchObject({ action: 'create', type: 'accessRole', objectId: 'r-1' })
    expect(line('PUT', 'accounts/:id/access-roles', { params: { id: 'u-2' }, body: { accessRoleIds: ['r-1'] } })).toMatchObject({ action: 'update', type: 'account', objectId: 'u-2' })
  })

  it('compte créé : { account, link }, sans rien garder du lien', () => {
    const result = { account: { id: 'u-2', email: 'x@exemple.fr' }, link: { token: 'jeton-secret' } }
    expect(line('POST', 'accounts', { result })).toEqual({ authorId: 'u-admin', action: 'create', type: 'account', objectId: 'u-2' })
  })

  it('mot de passe choisi depuis un lien : le compte vient de la réponse, le jeton n’est jamais gardé', () => {
    const written = line('POST', 'auth/links/:token', { params: { token: 'jeton-secret' }, result: { accessToken: 'jwt', user: { id: 'u-2' } }, user: undefined })
    expect(written).toEqual({ authorId: 'u-2', action: 'update', type: 'account', objectId: 'u-2' })
  })

  it('abonnement à l’agenda : le compte, jamais l’adresse secrète', () => {
    expect(line('POST', 'calendar/subscription', { result: { token: 'jeton-secret' } })).toMatchObject({ type: 'calendarSubscription', objectId: 'u-admin' })
  })

  it('import : une seule ligne, sans identifiant', () => {
    expect(line('POST', 'people/import', { body: { file: 'xxx' }, result: { created: 3 } })).toMatchObject({ action: 'create', type: 'person', objectId: null })
  })

  it('pas de ligne pour une connexion, un aperçu ou une lecture', () => {
    expect(line('POST', 'auth/login', { result: { user: admin } })).toBeNull()
    expect(line('POST', 'auth/refresh')).toBeNull()
    expect(line('POST', 'people/import/preview')).toBeNull()
    expect(line('GET', 'bootstrap')).toBeNull()
    expect(line('GET', 'me/data')).toBeNull()
    expect(line('HEAD', 'people/:id/data', { params: { id: 'p-1' } })).toBeNull()
  })

  it('export des données par un admin', () => {
    expect(line('GET', 'people/:id/data', { params: { id: 'p-1' }, result: { fiche: { nom: 'Secret' } } })).toEqual({ authorId: 'u-admin', action: 'export', type: 'person', objectId: 'p-1' })
    expect(line('GET', 'people/export', { result: 'csv' })).toMatchObject({ action: 'export', type: 'person', objectId: null })
  })

  it('une route inconnue est couverte d’office, sans jeton ni texte pris pour un identifiant', () => {
    expect(line('PUT', 'widgets/:id/parts/:partId', { params: { id: 'w-1', partId: 'x-1' } })).toMatchObject({ action: 'update', type: 'widgets/parts', objectId: 'x-1' })
    expect(line('DELETE', 'widgets/:token', { params: { token: 'jeton-secret' } })).toMatchObject({ objectId: null })
    expect(line('POST', 'widgets', { result: { id: 'Jean Dupont' } })).toMatchObject({ objectId: null })
  })
})

describe('JournalInterceptor', () => {
  afterEach(() => vi.restoreAllMocks())

  const run = async (controller: Type, handler: string, req: object, outcome: CallHandler, create = vi.fn().mockResolvedValue({})) => {
    const interceptor = new JournalInterceptor({ journalEntry: { create } } as unknown as PrismaService)
    const ctx = {
      getType: () => 'http',
      getClass: () => controller,
      getHandler: () => controller.prototype[handler],
      switchToHttp: () => ({ getRequest: () => ({ params: {}, user: admin, ...req }) }),
    } as unknown as ExecutionContext
    const answer = await firstValueFrom(interceptor.intercept(ctx, outcome)).catch((err: Error) => err)
    // The line is written without holding the answer back.
    await new Promise((resolve) => setImmediate(resolve))
    return { answer, create }
  }
  const succeeds = (result?: unknown): CallHandler => ({ handle: () => of(result) })

  it('écrit une ligne qui ne contient rien de la demande ni de la réponse', async () => {
    const result = { id: 'p-1', firstName: 'Ada', notes: 'note privée' }
    const { answer, create } = await run(PeopleController, 'create', { body: { firstName: 'Ada', notes: 'note privée' } }, succeeds(result))
    expect(answer).toBe(result)
    expect(create.mock.calls).toEqual([[{ data: { authorId: 'u-admin', action: 'create', type: 'person', objectId: 'p-1' } }]])
  })

  it.each([
    [GroupsController, 'removeMember', { id: 'g-1', personId: 'p-1' }, { type: 'group', objectId: 'g-1' }],
    [PlansController, 'setStatus', { id: 'pl-1', assignmentId: 'as-1' }, { type: 'assignment', objectId: 'as-1' }],
    [AccountsController, 'newLink', { id: 'u-2' }, { type: 'account', action: 'update', objectId: 'u-2' }],
    [PersonalDataController, 'forPerson', { id: 'p-1' }, { type: 'person', action: 'export', objectId: 'p-1' }],
  ])('lit l’adresse sur le contrôleur : %o.%s', async (controller, handler, params, expected) => {
    const { create } = await run(controller as Type, handler, { params }, succeeds())
    expect(create).toHaveBeenCalledWith({ data: expect.objectContaining(expected) })
  })

  it('n’écrit rien pour une action refusée ou en échec', async () => {
    const { answer, create } = await run(PeopleController, 'update', { params: { id: 'p-1' } }, { handle: () => throwError(() => new Error('refus')) })
    expect(answer).toEqual(new Error('refus'))
    expect(create).not.toHaveBeenCalled()
  })

  it('n’écrit rien quand un envoi répété rend ce qui existe déjà', async () => {
    const creation = creationTable()
    const prisma = { creation, $transaction: (fn: (tx: unknown) => unknown) => fn({ creation }) } as unknown as PrismaService
    const send = () => createOnce(prisma, { user: admin, kind: 'person', request: { id: 'p-1' } }, async () => ({ id: 'p-1' }), async () => ({ id: 'p-1' }))
    expect((await run(PeopleController, 'create', {}, succeeds(await send()))).create).toHaveBeenCalledOnce()
    expect((await run(PeopleController, 'create', {}, succeeds(await send()))).create).not.toHaveBeenCalled()
  })

  it('n’écrit rien pour une connexion', async () => {
    const { create } = await run(AuthController, 'login', { user: undefined }, succeeds({ user: admin }))
    expect(create).not.toHaveBeenCalled()
  })

  it.each([
    ['rejet', vi.fn().mockRejectedValue(new Error('base arrêtée'))],
    ['erreur immédiate', vi.fn(() => { throw new Error('base arrêtée') })],
  ])('panne du journal (%s) : l’action réussit et l’erreur va dans les logs, sans le jeton', async (_, create) => {
    const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined)
    const result = { user: { id: 'u-2' } }
    const { answer } = await run(AuthController, 'acceptLink', { params: { token: 'jeton-secret' }, user: undefined }, succeeds(result), create)
    expect(answer).toBe(result)
    expect(log).toHaveBeenCalledOnce()
    expect(log.mock.calls[0][0]).toContain('base arrêtée')
    expect(log.mock.calls[0][0]).not.toContain('jeton-secret')
  })

  it('n’attend pas le journal pour répondre', async () => {
    const { answer } = await run(PeopleController, 'remove', { params: { id: 'p-1' } }, succeeds('fait'), vi.fn(() => new Promise(() => undefined)))
    expect(answer).toBe('fait')
  })
})

describe('JournalService', () => {
  const row = (id: number, authorId: string | null = 'u-1') => ({ id, createdAt: new Date('2026-12-21T10:00:00Z'), authorId, action: 'update', type: 'song', objectId: null })
  const setup = (rows: ReturnType<typeof row>[]) => {
    const findMany = vi.fn().mockResolvedValue(rows)
    const users = vi.fn().mockResolvedValue([{ id: 'u-1', person: { firstName: 'Ada', lastName: 'Test' } }])
    const db = { journalEntry: { findMany }, user: { findMany: users } }
    const prisma = { ...db, $transaction: (fn: (tx: typeof db) => unknown) => fn(db) }
    return { findMany, service: new JournalService(prisma as unknown as PrismaService) }
  }

  it('nomme l’auteur, sauf si son compte a été supprimé', async () => {
    const { entries } = await setup([row(3), row(2, 'u-parti'), row(1, null)]).service.list({})
    expect(entries.map((e) => e.author)).toEqual([{ id: 'u-1', name: 'Ada Test' }, { id: 'u-parti', name: undefined }, undefined])
  })

  it('donne un curseur seulement s’il reste une page', async () => {
    const full = await setup(Array.from({ length: 51 }, (_, i) => row(100 - i))).service.list({})
    expect(full.entries).toHaveLength(50)
    expect(full.nextCursor).toBe(51)
    const last = await setup(Array.from({ length: 50 }, (_, i) => row(50 - i))).service.list({ cursor: 51 })
    expect(last.entries).toHaveLength(50)
    expect(last.nextCursor).toBeUndefined()
  })

  it('combine les filtres, début compris et fin exclue', async () => {
    const { service, findMany } = setup([])
    await service.list({ cursor: 9, type: 'song', author: 'deleted', from: '2026-12-01T00:00:00.000Z', to: '2027-01-01T00:00:00.000Z' })
    expect(findMany.mock.calls[0][0].where).toEqual({
      id: { lt: 9 },
      type: 'song',
      authorId: { notIn: ['u-1'] },
      createdAt: { gte: new Date('2026-12-01T00:00:00Z'), lt: new Date('2027-01-01T00:00:00Z') },
    })
  })
})
