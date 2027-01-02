import 'reflect-metadata'
import type { INestApplication } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { Test } from '@nestjs/testing'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PERMISSIONS } from '../access-roles/rules'
import { AppModule } from '../app.module'
import { DELEGATIONS, IS_PUBLIC, ROLES } from '../auth/decorators'
import { VISIBLE_AS, type ViewAsPayload } from '../auth/view-as'
import { EXTERNAL_CONTENT } from '../external/api-key.guard'
import { CONTENTS, newKey } from '../external/rules'
import { routeOf } from '../journal/routes'
import { PrismaService } from '../prisma/prisma.service'
import { controllersOf } from './controllers'

/**
 * Who may call each route. A new route must be added here, or the test fails.
 * - public: without an account.
 * - key: an access key for other tools, and no account: see external.spec.ts.
 * - member: any account. The service checks that a member only acts for themself, or on what they may see.
 * - leader: any account passes the guard, then the service refuses everyone but an admin or the group's leader.
 * - admin: refused to members before anything is read.
 */
const ROUTES = {
  public: [
    'GET account-requests/settings',
    'POST account-requests',
    'GET auth/links/:token',
    'POST auth/links/:token',
    'POST auth/login',
    'POST auth/refresh',
    'GET calendar/feed/:file',
    'GET health',
    'GET organization',
    'GET public-page',
  ],
  key: ['GET external/announcements', 'GET external/events', 'GET external/services'],
  member: [
    'GET department-requests',
    'GET department-requests/past/inbox',
    'GET department-requests/past/mine',
    'POST department-requests',
    'POST department-requests/:id/withdraw',
    'POST department-requests/parts/:id/decision',
    'GET private-messages',
    'GET private-messages/contacts',
    'GET private-messages/:id',
    'POST private-messages',
    'POST private-messages/:id/read',
    'PUT private-messages/:id/block',
    'DELETE private-messages/:id/messages/:messageId',
    'POST private-messages/:id/messages/:messageId/report',
    'GET history/announcements',
    'POST announcements',
    'DELETE announcements/:id',
    'PATCH announcements/:id',
    'GET auth/me',
    'POST auth/password',
    'GET bootstrap',
    'DELETE calendar/subscription',
    'GET calendar/subscription',
    'POST calendar/subscription',
    'POST event-requests',
    'DELETE event-requests/:id',
    'POST events/:eventId/registrations',
    'DELETE forms/:id/response',
    'PUT forms/:id/response',
    'PUT groups/:groupId/meetings/:id/response',
    'POST groups/:id/join',
    'DELETE groups/:id/members/:personId',
    'GET groups/:id/messages',
    'POST groups/:id/messages',
    'POST groups/:id/requests',
    'DELETE groups/:id/requests/:requestId',
    'GET list-choices/:list/:id/uses',
    'GET me/data',
    'POST open-positions/:id/sign-up',
    'PATCH plans/:id/assignments/:assignmentId',
    'PATCH plans/:id/items/:itemId/part',
    'POST registrations',
    'DELETE registrations/:id',
    'GET directory',
    'PUT directory/me',
    'GET reminders',
    'PUT reminders/devices',
    'POST reminders/devices/remove',
    'PUT service-preferences/:personId',
    'POST unavailabilities',
    'DELETE unavailabilities/:id',
  ],
  leader: [
    'POST groups/:groupId/files',
    'DELETE groups/:groupId/files/:id',
    'GET files/:id',
    'POST groups/:groupId/links',
    'DELETE groups/:groupId/links/:id',
    'PATCH groups/:groupId/links/:id',
    'POST groups/:groupId/meetings',
    'DELETE groups/:groupId/meetings/:id',
    'PATCH groups/:groupId/meetings/:id',
    'POST groups/:id/members',
    'POST groups/:id/requests/:requestId/review',
  ],
  admin: [
    'PATCH account-requests/settings',
    'POST account-requests/:id/accept',
    'POST account-requests/:id/reject',
    'GET department-requests/settings',
    'PATCH department-requests/settings',
    'GET private-messages/reports',
    'POST private-messages/reports/:id/handle',
    'POST api-keys',
    'DELETE api-keys/:id',
    'POST access-roles',
    'PATCH access-roles/:id',
    'DELETE access-roles/:id',
    'PUT accounts/:id/access-roles',
    'PUT accounts/:id/donations',
    'PUT accounts/:id/pastoral',
    'GET history/pastoral',
    'POST pastoral-notes',
    'PATCH pastoral-notes/:id',
    'DELETE pastoral-notes/:id',
    'POST accounts',
    'DELETE accounts/:id',
    'PATCH accounts/:id',
    'POST accounts/:id/link',
    'POST accounts/:id/view-as',
    'POST announcements/:id/review',
    'POST check-ins',
    'POST check-ins/children',
    'POST check-ins/children/leave',
    'POST check-ins/:id/leave',
    'POST check-ins/:id/return',
    'DELETE check-ins/:id',
    'POST custom-fields',
    'DELETE custom-fields/:id',
    'PATCH custom-fields/:id',
    'POST custom-fields/:id/move',
    'POST list-choices/:list',
    'PATCH list-choices/:list/:id',
    'DELETE list-choices/:list/:id',
    'POST list-choices/:list/:id/move',
    'GET list-choices/:list/:id/uses',
    'POST donations',
    'DELETE donations/:id',
    'PATCH donations/:id',
    'POST event-requests/:id/accept',
    'POST event-requests/:id/reject',
    'POST events',
    'POST events/import',
    'POST events/import/preview',
    'GET events/import/template',
    'POST events/series',
    'PATCH events/:id/series',
    'DELETE events/:id/series',
    'DELETE events/:id',
    'POST events/:eventId/allocations',
    'PATCH allocations/:id',
    'DELETE allocations/:id',
    'PUT allocations/:id/placements/:registrationId',
    'POST allocations/:id/auto',
    'PATCH events/:id',
    'POST forms',
    'DELETE forms/:id',
    'PATCH forms/:id',
    'POST forms/:id/close',
    'GET forms/:id/export',
    'POST forms/:id/open',
    'GET forms/:id/responses',
    'POST groups',
    'DELETE groups/:id',
    'PATCH groups/:id',
    'POST headcounts',
    'DELETE headcounts/:id',
    'PUT headcounts/:id',
    'GET headcounts/export',
    'GET history/donations',
    'GET history/events',
    'GET history/events/:id',
    'GET history/groups/:id',
    'GET history/pathways/:id',
    'GET history/people/:id',
    'GET history/plans',
    'GET history/plans/:id/songs',
    'GET history/songs/:id',
    'GET history/tasks',
    'POST households',
    'DELETE households/:id',
    'PATCH households/:id',
    'POST households/:id/members',
    'DELETE households/:id/members/:personId',
    'PATCH households/:id/members/:personId',
    'GET journal',
    'DELETE open-positions/:id',
    'PATCH open-positions/:id',
    'PATCH organization',
    'PATCH pathway-follow-ups/:id',
    'POST pathway-follow-ups/:id/end',
    'POST pathway-follow-ups/:id/move',
    'POST pathway-follow-ups/:id/resume',
    'POST pathways',
    'DELETE pathways/:id',
    'PATCH pathways/:id',
    'POST pathways/:id/follow-ups',
    'POST people',
    'DELETE people/:id',
    'PATCH people/:id',
    'GET people/:id/data',
    'POST people/:id/keep',
    'POST people/:id/merge',
    'GET people/:id/merge/:absorbedId',
    'GET people/export',
    'GET people/inactive',
    'POST people/import',
    'POST people/import/preview',
    'GET people/import/template',
    'POST person-lists',
    'DELETE person-lists/:id',
    'PATCH person-lists/:id',
    'GET person-lists/:id/people',
    'POST plans',
    'DELETE plans/:id',
    'PATCH plans/:id',
    'POST plans/:id/assignments',
    'DELETE plans/:id/assignments/:assignmentId',
    'POST plans/:id/items',
    'POST plans/:id/live/start',
    'POST plans/:id/live/move',
    'POST plans/:id/live/stop',
    'DELETE plans/:id/items/:itemId',
    'PATCH plans/:id/items/:itemId',
    'PATCH plans/:id/roles',
    'POST plans/:id/items/:itemId/move',
    'GET plans/:id/proposal',
    'POST plans/:id/proposal',
    'POST plans/:planId/open-positions',
    'PATCH public-page',
    'POST resources',
    'DELETE resources/:id',
    'PATCH resources/:id',
    'POST service-types',
    'POST service-types/:id/move',
    'GET service-types/sabbath-template',
    'DELETE service-types/:id',
    'PATCH service-types/:id',
    'POST songs',
    'DELETE songs/:id',
    'PATCH songs/:id',
    'POST songs/:songId/files',
    'DELETE songs/:songId/files/:id',
    'POST songs/:songId/arrangements',
    'DELETE songs/:songId/arrangements/:id',
    'PATCH songs/:songId/arrangements/:id',
    'POST songs/import',
    'GET stats',
    'POST automations',
    'DELETE automations/:id',
    'PATCH automations/:id',
    'POST tasks',
    'DELETE tasks/:id',
    'PATCH tasks/:id',
    'POST teams',
    'DELETE teams/:id',
    'PATCH teams/:id',
  ],
}

/**
 * Every read, when a super-admin looks through someone's account (« Voir comme »). A new GET must be added here.
 * - visible: no side effect, and nothing the super-admin could not read with their own account.
 * - masked: private to the person, journaled, a file to take out, or only for admins, who cannot be seen.
 */
const VIEW_AS = {
  visible: [
    'GET bootstrap',
    'GET directory',
    'GET files/:id',
    'GET forms/:id/responses',
    'GET groups/:id/messages',
    'GET history/announcements',
    'GET history/events',
    'GET history/events/:id',
    'GET history/pathways/:id',
    'GET history/plans',
    'GET history/plans/:id/songs',
    'GET history/songs/:id',
    'GET plans/:id/proposal',
    'GET service-types/sabbath-template',
    'GET stats',
  ],
  masked: [
    'GET auth/me',
    'GET calendar/subscription',
    'GET department-requests',
    'GET department-requests/past/inbox',
    'GET department-requests/past/mine',
    'GET department-requests/settings',
    'GET events/import/template',
    'GET forms/:id/export',
    'GET headcounts/export',
    'GET history/donations',
    'GET history/groups/:id',
    'GET history/pastoral',
    'GET history/people/:id',
    'GET history/tasks',
    'GET journal',
    'GET list-choices/:list/:id/uses',
    'GET me/data',
    'GET people/:id/data',
    'GET people/:id/merge/:absorbedId',
    'GET people/export',
    'GET people/import/template',
    'GET people/inactive',
    'GET person-lists/:id/people',
    'GET private-messages',
    'GET private-messages/:id',
    'GET private-messages/contacts',
    'GET private-messages/reports',
    'GET reminders',
  ],
}

const guardOf = (roles: string[] | undefined, isPublic: boolean | undefined, content: string | undefined) => (content ? 'key' : isPublic ? 'public' : roles?.length ? roles.join() : 'member')

/** `METHOD path` → what the decorators of the real controllers say. */
const delegations: Record<string, string[]> = {}
const visibleAs: string[] = []
const declared = new Map(
  controllersOf(AppModule).flatMap((controller) =>
    Object.getOwnPropertyNames(controller.prototype).flatMap((name) => {
      const handler = controller.prototype[name]
      const route = routeOf(controller, handler)
      if (!route) return []
      const read = (key: string) => Reflect.getMetadata(key, handler) ?? Reflect.getMetadata(key, controller)
      const grants: string[] | undefined = read(DELEGATIONS)
      if (grants?.length) delegations[`${route.method} ${route.path}`] = [...grants].sort()
      if (Reflect.getMetadata(VISIBLE_AS, handler)) visibleAs.push(`${route.method} ${route.path}`)
      return [[`${route.method} ${route.path}`, guardOf(read(ROLES), read(IS_PUBLIC), read(EXTERNAL_CONTENT))] as const]
    }),
  ),
)

describe('droits de chaque route', () => {
  let app: INestApplication
  let url: string
  let token: string
  /** Rights of the only account, a member. */
  let permissions: string[] = []
  let personal: { seesDonations?: boolean; seesPastoral?: boolean } = {}
  let role = 'member'
  const key = newKey()
  const superAdmin = { id: 'a1', email: 'admin@exemple.fr', role: 'admin', personId: 'p2', tokenVersion: 0, accessRoles: [] }

  beforeAll(async () => {
    vi.stubEnv('JWT_ACCESS_SECRET', 'acces-de-test')
    vi.stubEnv('JWT_REFRESH_SECRET', 'rafraichissement-de-test')
    const member = { id: 'u1', email: 'membre@exemple.fr', role: 'member', personId: 'p1', tokenVersion: 0 }
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({
        user: { findUnique: async ({ where }: { where: { id: string } }) => (where.id === superAdmin.id ? superAdmin : { ...member, role, ...personal, accessRoles: [{ permissions }] }) },
        apiKey: { findUnique: async ({ where }: { where: { keyHash: string } }) => (where.keyHash === key.columns.keyHash ? { id: 'k1', contents: CONTENTS, endDate: null } : null), updateMany: async () => ({ count: 1 }) },
        calendarEvent: { findMany: async () => [] },
        plan: { findMany: async () => [] },
        announcement: { findMany: async () => [] },
        $transaction<T>(read: (client: unknown) => Promise<T>) { return read(this) },
      })
      .compile()
    app = module.createNestApplication({ logger: false })
    await app.listen(0, '127.0.0.1')
    url = await app.getUrl()
    token = await new JwtService().signAsync({ sub: member.id, ver: 0 }, { secret: 'acces-de-test' })
  })
  afterAll(async () => {
    await app.close()
    vi.unstubAllEnvs()
  })

  const call = async (route: string, headers: Record<string, string> = {}) => {
    const [method, path] = route.split(' ')
    return (await fetch(`${url}/${path.replaceAll(/:\w+/g, 'x')}`, { method, headers })).status
  }
  /** The routes that answer something else than `status`. */
  const others = async (routes: string[], status: number, headers?: Record<string, string>) => {
    const answers = await Promise.all(routes.map(async (route) => ({ route, status: await call(route, headers) })))
    return answers.filter((a) => a.status !== status)
  }

  it('« Voir comme » : chaque lecture est classée, et seules les lectures permises portent la marque', () => {
    const reads = [...declared].filter(([route, right]) => route.startsWith('GET') && right !== 'public' && right !== 'key').map(([route]) => route)
    expect([...VIEW_AS.visible, ...VIEW_AS.masked].sort()).toEqual(reads.sort())
    expect(visibleAs.sort()).toEqual(VIEW_AS.visible)
  })

  it('« Voir comme » : toute écriture et toute lecture non permise sont refusées, même avec tous les droits', async () => {
    permissions = [...PERMISSIONS]
    personal = { seesDonations: true, seesPastoral: true }
    const payload: ViewAsPayload = { viewed: 'u1', viewedVer: 0, by: 'a1', byVer: 0 }
    const headers = { authorization: `Bearer ${await new JwtService().signAsync(payload, { secret: 'acces-de-test' })}` }
    const signedIn = [...ROUTES.member, ...ROUTES.leader, ...ROUTES.admin]
    const refused = signedIn.filter((route) => !VIEW_AS.visible.includes(route))
    expect(await others(refused, 403, headers)).toEqual([])
    for (const route of VIEW_AS.masked) expect(await call(route.replace('GET', 'HEAD'), headers), route).toBe(403)
    permissions = []
    personal = {}
  })

  it('toute route de l’API est dans la liste, avec le droit de ses décorateurs', () => {
    const expected = Object.entries(ROUTES).flatMap(([right, routes]) => routes.map((route) => [route, right === 'leader' ? 'member' : right]))
    expect(Object.fromEntries(declared)).toEqual(Object.fromEntries(expected))
  })

  it('chaque exception aux droits admin correspond strictement aux responsabilités prévues', () => {
    const expected: Record<string, string[]> = {}
    const allow = (permission: string, ...routes: string[]) => {
      for (const route of routes) expected[route] = [...(expected[route] ?? []), permission].sort()
    }
    allow('announcements', 'POST announcements/:id/review')
    allow('people', 'POST people', 'PATCH people/:id')
    allow('stats', 'GET stats')
    allow('giving', 'POST donations', 'PATCH donations/:id', 'DELETE donations/:id', 'GET history/donations')
    allow('pastoral', 'GET history/pastoral', 'POST pastoral-notes', 'PATCH pastoral-notes/:id', 'DELETE pastoral-notes/:id')
    allow('pathways', 'POST pathways', 'PATCH pathways/:id', 'DELETE pathways/:id', 'POST pathways/:id/follow-ups',
      'POST pathway-follow-ups/:id/move', 'POST pathway-follow-ups/:id/end', 'POST pathway-follow-ups/:id/resume', 'GET history/pathways/:id')
    allow('teams', 'POST teams', 'PATCH teams/:id', 'DELETE teams/:id', 'GET service-types/sabbath-template', 'POST service-types', 'PATCH service-types/:id', 'DELETE service-types/:id', 'POST service-types/:id/move', 'GET history/plans')
    allow('attendance', 'POST check-ins', 'POST check-ins/children', 'POST check-ins/children/leave', 'POST check-ins/:id/leave', 'POST check-ins/:id/return', 'DELETE check-ins/:id', 'POST headcounts', 'PUT headcounts/:id', 'DELETE headcounts/:id',
      'GET headcounts/export', 'GET history/plans', 'GET history/events', 'GET history/events/:id')
    allow('events', 'POST events/:eventId/allocations', 'PATCH allocations/:id', 'DELETE allocations/:id', 'PUT allocations/:id/placements/:registrationId', 'POST allocations/:id/auto', 'POST events', 'POST events/import', 'POST events/import/preview', 'GET events/import/template', 'PATCH events/:id', 'DELETE events/:id', 'POST events/series', 'PATCH events/:id/series', 'DELETE events/:id/series', 'POST resources', 'PATCH resources/:id', 'DELETE resources/:id',
      'POST event-requests/:id/accept', 'POST event-requests/:id/reject', 'GET history/plans', 'GET history/events', 'GET history/events/:id')
    allow('forms', 'POST forms', 'PATCH forms/:id', 'DELETE forms/:id', 'POST forms/:id/open', 'POST forms/:id/close', 'GET forms/:id/export', 'GET forms/:id/responses')
    allow('songs', 'POST songs', 'PATCH songs/:id', 'DELETE songs/:id', 'POST songs/import', 'POST songs/:songId/files', 'DELETE songs/:songId/files/:id', 'POST songs/:songId/arrangements',
      'PATCH songs/:songId/arrangements/:id', 'DELETE songs/:songId/arrangements/:id', 'GET history/plans', 'GET history/plans/:id/songs', 'GET history/songs/:id')
    allow('planning', 'PATCH plans/:id/roles', 'POST plans', 'PATCH plans/:id', 'DELETE plans/:id', 'POST plans/:id/assignments', 'DELETE plans/:id/assignments/:assignmentId',
      'POST plans/:id/items', 'PATCH plans/:id/items/:itemId', 'DELETE plans/:id/items/:itemId', 'POST plans/:id/items/:itemId/move', 'POST plans/:id/live/start', 'POST plans/:id/live/move', 'POST plans/:id/live/stop',
      'GET plans/:id/proposal', 'POST plans/:id/proposal', 'POST plans/:planId/open-positions', 'PATCH open-positions/:id', 'DELETE open-positions/:id', 'GET history/plans', 'GET history/plans/:id/songs', 'GET history/songs/:id')
    expect(delegations).toEqual(expected)
  })

  it('sans compte, seules les routes publiques répondent', async () => {
    expect(await others([...ROUTES.key, ...ROUTES.member, ...ROUTES.leader, ...ROUTES.admin], 401)).toEqual([])
  })

  it('une clé d’accès n’ouvre que ses routes, et aucun compte ne les ouvre', async () => {
    const headers = { authorization: `Bearer ${key.secret}` }
    expect(await others(ROUTES.key, 200, headers)).toEqual([])
    expect(await others([...ROUTES.member, ...ROUTES.leader, ...ROUTES.admin], 401, headers)).toEqual([])
    for (const as of ['member', 'admin']) {
      role = as
      expect(await others(ROUTES.key, 401, { authorization: `Bearer ${token}` }), as).toEqual([])
    }
    role = 'member'
  })

  it('un membre est refusé sur toutes les routes admin', async () => {
    expect(await others(ROUTES.admin, 403, { authorization: `Bearer ${token}` })).toEqual([])
  })

  it.each(PERMISSIONS)('le droit « %s » seul n’ouvre que ses routes admin', async (permission) => {
    permissions = [permission]
    const closed = ROUTES.admin.filter((route) => !delegations[route]?.includes(permission))
    expect(await others(closed, 403, { authorization: `Bearer ${token}` })).toEqual([])
    permissions = []
  })

  it.each([['giving', { seesDonations: true }, 4], ['pastoral', { seesPastoral: true }, 4]])('le droit personnel « %s » seul n’ouvre que ses routes, et un admin ne les a pas sans lui', async (right, given, count) => {
    const headers = { authorization: `Bearer ${token}` }
    const routes = ROUTES.admin.filter((route) => delegations[route]?.includes(right))
    expect(routes).toHaveLength(count)
    personal = given
    expect(await others(ROUTES.admin.filter((route) => !routes.includes(route)), 403, headers)).toEqual([])
    for (const route of routes) expect(await call(route, headers)).not.toBe(403)
    personal = {}
    role = 'admin'
    expect(await others(routes, 403, headers)).toEqual([])
    role = 'member'
    // A role that would name it gives nothing: it is not one of the rights of a role.
    permissions = [right]
    expect(await others(routes, 403, headers)).toEqual([])
    permissions = []
  })
})
