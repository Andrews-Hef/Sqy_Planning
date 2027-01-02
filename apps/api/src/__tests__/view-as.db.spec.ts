/**
 * « Voir comme » sur une vraie base : ce qu'un super-administrateur voit et ne voit pas, et quand cela s'arrête.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run view-as.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { BootstrapData, ViewAsSession } from '@rassemble/shared'
import { JwtService } from '@nestjs/jwt'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PERMISSIONS } from '../access-roles/rules'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const run = `voir-comme-${randomUUID()}`
const SECRET_TEXT = `secret-${randomUUID()}`

describe.skipIf(!url)('voir comme, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>

  beforeAll(async () => {
    api = await startApi(url!, run)
  })
  afterAll(async () => {
    if (!api) return
    // Without their author once the test has removed the account.
    const people = await api.prisma.person.findMany({ where: { lastName: run }, select: { id: true } })
    await api.prisma.journalEntry.deleteMany({ where: { type: 'viewAs', objectId: { in: people.map((p) => p.id) } } })
    await api.prisma.donation.deleteMany({ where: { person: { lastName: run } } })
    await api.prisma.accessRole.deleteMany({ where: { name: { startsWith: run } } })
    await api.stop()
  })

  /** A new account, and its own session. */
  async function newUser(role: 'admin' | 'member' = 'member') {
    const personId = await api.newPerson()
    const token = await api.signIn(personId, role)
    const { id } = await api.prisma.user.findUniqueOrThrow({ where: { personId } })
    return { id, personId, token }
  }
  const start = (token: string, id: string) => api.callAs<ViewAsSession>(token, 'POST', `/accounts/${id}/view-as`)
  /** A new super-admin who sees the app as a new member. */
  async function viewing() {
    const [admin, viewed] = [await newUser('admin'), await newUser()]
    const { status, data } = await start(admin.token, viewed.id)
    expect(status).toBe(200)
    return { admin, viewed, access: data, read: (path: string) => api.callAs(data.accessToken, 'GET', path) }
  }

  it('donne 30 minutes, sans rafraîchissement, et une ligne au journal au nom du super-administrateur', async () => {
    const { admin, viewed, access } = await viewing()
    expect(access).toEqual({ accessToken: expect.any(String), expiresInMs: 30 * 60_000, user: expect.objectContaining({ id: viewed.id, role: 'member', viewedBy: admin.id }) })
    const { iat, exp } = new JwtService().decode<{ iat: number; exp: number }>(access.accessToken)
    expect(exp - iat).toBe(30 * 60)
    await api.journalWritten()
    const lines = await api.prisma.journalEntry.findMany({ where: { authorId: { in: [admin.id, viewed.id] } } })
    expect(lines).toEqual([expect.objectContaining({ authorId: admin.id, type: 'viewAs', objectId: viewed.personId })])
  })

  it('montre les données de la personne, sans ses dons ni aucun droit personnel, même si elle les a', async () => {
    const { viewed, read } = await viewing()
    await api.prisma.user.update({ where: { id: viewed.id }, data: { seesDonations: true, seesPastoral: true } })
    await api.prisma.donation.create({ data: { personId: viewed.personId, date: new Date(), amount: 4321, fund: 'offrandes', method: 'especes' } })
    await api.prisma.pastoralNote.create({ data: { personId: viewed.personId, text: SECRET_TEXT } })
    await api.prisma.departmentRequest.create({ data: { authorId: viewed.id, circuitName: 'Test', title: SECRET_TEXT } })

    const own = await api.callAs<BootstrapData>(viewed.token, 'GET', '/bootstrap')
    expect(own.data.donations).toHaveLength(1)
    // At the same time: the answer is never shared with the person's own.
    const [seen, theirs] = await Promise.all([read('/bootstrap'), api.callAs<BootstrapData>(viewed.token, 'GET', '/bootstrap')])
    const data = seen.data as BootstrapData
    expect(seen.status).toBe(200)
    expect(data).toMatchObject({ currentUserId: viewed.personId, donations: [] })
    expect(data.permissions ?? []).toEqual([])
    expect(seen.text).not.toContain(SECRET_TEXT)
    expect(theirs.data.donations).toHaveLength(1)
    for (const path of ['/history/donations', '/history/pastoral', '/department-requests', '/department-requests/past/mine', '/me/data', '/calendar/subscription', '/reminders', '/auth/me']) {
      const answer = await read(path)
      expect(answer, path).toMatchObject({ status: 403, data: { message: expect.stringContaining('Masqué dans ce mode') } })
      expect(answer.text).not.toContain(SECRET_TEXT)
    }
  })

  it('applique les droits délégués de la personne, jamais plus', async () => {
    const { viewed, read } = await viewing()
    await api.prisma.accessRole.create({ data: { name: `${run} tous`, permissions: [...PERMISSIONS], users: { connect: { id: viewed.id } } } })
    const { data } = await read('/bootstrap')
    expect([...(data as BootstrapData).permissions!].sort()).toEqual([...PERMISSIONS].sort())
    expect((await read('/journal')).status).toBe(403)
  })

  it('refuse toute écriture, sans rien changer', async () => {
    const { viewed, access } = await viewing()
    const call = (method: string, path: string, body: unknown) => api.callAs(access.accessToken, method, path, body)
    const refused = { status: 403, data: { message: expect.stringContaining('Lecture seule') } }
    expect(await call('POST', '/unavailabilities', { startDate: '2030-01-01', endDate: '2030-01-02' })).toMatchObject(refused)
    expect(await call('POST', '/auth/password', { currentPassword: 'x', newPassword: randomUUID() })).toMatchObject(refused)
    expect(await call('POST', '/calendar/subscription', {})).toMatchObject(refused)
    expect(await call('POST', `/accounts/${viewed.id}/view-as`, {})).toMatchObject(refused)
    expect(await api.prisma.unavailability.count({ where: { personId: viewed.personId } })).toBe(0)
    // Not a session either: nothing to renew.
    expect((await api.callAs('', 'POST', '/auth/refresh', { refreshToken: access.accessToken })).status).toBe(401)
  })

  it.each([
    ['la personne change de mot de passe', 'viewed', { tokenVersion: { increment: 1 } }],
    ['la personne devient super-administrateur', 'viewed', { role: 'admin' }],
    ['le super-administrateur change de mot de passe', 'admin', { tokenVersion: { increment: 1 } }],
    ['le super-administrateur perd son rôle', 'admin', { role: 'member' }],
  ] as const)('s’arrête tout de suite quand %s', async (_, who, data) => {
    const all = await viewing()
    expect((await all.read('/bootstrap')).status).toBe(200)
    await api.prisma.user.update({ where: { id: all[who].id }, data })
    expect((await all.read('/bootstrap')).status).toBe(401)
  })

  it.each(['viewed', 'admin'] as const)('s’arrête tout de suite quand un des deux accès est retiré (%s)', async (who) => {
    const all = await viewing()
    await api.prisma.user.delete({ where: { id: all[who].id } })
    expect((await all.read('/bootstrap')).status).toBe(401)
  })

  it('refuse un responsable délégué, soi-même, un autre super-administrateur, une invitation en attente', async () => {
    const [admin, other, member, delegate, invited] = [await newUser('admin'), await newUser('admin'), await newUser(), await newUser(), await newUser()]
    await api.prisma.accessRole.create({ data: { name: `${run} délégué`, permissions: [...PERMISSIONS], users: { connect: { id: delegate.id } } } })
    await api.prisma.user.update({ where: { id: invited.id }, data: { passwordHash: null } })
    expect((await start(delegate.token, member.id)).status).toBe(403)
    expect((await start(admin.token, admin.id)).status).toBe(400)
    expect((await start(admin.token, other.id)).status).toBe(409)
    expect((await start(admin.token, invited.id)).status).toBe(409)
    expect((await start(admin.token, randomUUID())).status).toBe(404)
    await api.journalWritten()
    expect(await api.prisma.journalEntry.count({ where: { authorId: { in: [admin.id, delegate.id] } } })).toBe(0)
  })
})
