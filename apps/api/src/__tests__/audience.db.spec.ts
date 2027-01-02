/**
 * Qui le temps réel prévient d'un pointage ou d'un message : exactement les comptes dont une lecture change.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run audience.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { GroupMessage } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PERMISSIONS } from '../access-roles/rules'
import type { Prisma } from '../generated/prisma/client'
import { adminAudience, allocationAudience, checkInAudience, messageAudience } from '../realtime/audience'
import { RealtimeGateway } from '../realtime/realtime.gateway'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const run = `audience-${randomUUID()}`
const ids = { event: randomUUID(), group: randomUUID() }

describe.skipIf(!url)('destinataires du temps réel, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  /** Name → session and fiche of each account of the test. */
  const accounts = new Map<string, { token: string; personId: string }>()

  beforeAll(async () => {
    api = await startApi(url!, run)
    const { prisma } = api
    for (const name of ['admin', 'arrivé', 'du groupe', 'responsable du groupe', 'autre', ...PERMISSIONS]) {
      const personId = await api.newPerson(name)
      accounts.set(name, { personId, token: await api.signIn(personId, name === 'admin' ? 'admin' : 'member') })
    }
    const personIdOf = (name: string) => accounts.get(name)!.personId
    for (const grant of PERMISSIONS) {
      await prisma.accessRole.create({ data: { name: `${run} ${grant}`, permissions: [grant], users: { connect: { personId: personIdOf(grant) } } } })
    }
    await prisma.calendarEvent.create({ data: { id: ids.event, title: run, category: 'culte', start: new Date(), durationMin: 60 } })
    // The leader is not a member: their discussion stays closed to them.
    await prisma.group.create({ data: { id: ids.group, name: run, category: 'maison', leaderId: personIdOf('responsable du groupe'), members: { create: { personId: personIdOf('du groupe') } } } })
  })
  afterAll(async () => {
    if (!api) return
    await api.prisma.calendarEvent.deleteMany({ where: { id: ids.event } })
    await api.prisma.group.deleteMany({ where: { id: ids.group } })
    await api.prisma.accessRole.deleteMany({ where: { name: { startsWith: run } } })
    await api.stop()
  })

  /** Everything each account can read about it. A refusal is an answer like another. */
  async function readings(paths: string[]) {
    const all = new Map<string, string>()
    for (const [name, { token }] of accounts) {
      const texts: string[] = []
      for (const path of paths) texts.push((await api.callAs(token, 'GET', path)).text)
      all.set(name, texts.join('\n'))
    }
    return all
  }

  async function told(audience: Prisma.UserWhereInput) {
    const users = await api.prisma.user.findMany({ where: { AND: [audience, { personId: { in: [...accounts.values()].map((a) => a.personId) } }] }, select: { personId: true } })
    return [...accounts].filter(([, a]) => users.some((u) => u.personId === a.personId)).map(([name]) => name)
  }

  async function changedBy(paths: string[], write: () => Promise<{ status: number }>) {
    const before = await readings(paths)
    expect((await write()).status).toBe(201)
    const after = await readings(paths)
    return [...accounts.keys()].filter((name) => before.get(name) !== after.get(name))
  }

  it('pointage : ceux qui gèrent les présences, pas la personne arrivée', async () => {
    const { personId } = accounts.get('arrivé')!
    const year = new Date().getFullYear()
    const changed = await changedBy(['/bootstrap', '/history/plans', `/stats?from=${year}-01-01&to=${year}-12-31`, `/history/events/${ids.event}`, `/history/people/${personId}`], async () => {
      return api.call('admin', 'POST', '/check-ins', { id: randomUUID(), personId, eventId: ids.event, eventName: run, date: new Date().toISOString() })
    })
    expect(changed).toEqual(['admin', 'attendance'])
    expect(await told(checkInAudience(undefined))).toEqual(changed)
  })

  it('répartition des inscrits : ceux qui lisent toutes les inscriptions, et les inscrits', async () => {
    const eventId = randomUUID()
    await api.prisma.calendarEvent.create({ data: { id: eventId, title: run, category: 'culte', start: new Date(Date.now() + 86_400_000), durationMin: 60, registrationEnabled: true, registrations: { create: { personId: accounts.get('arrivé')!.personId } } } })
    const { id: registrationId } = await api.prisma.registration.findFirstOrThrow({ where: { eventId } })
    const slot = { id: randomUUID(), name: 'Bus 1' }
    const { data: split } = await api.call<{ id: string }>('admin', 'POST', `/events/${eventId}/allocations`, { name: 'Bus', slots: [slot] })
    await api.call('admin', 'PUT', `/allocations/${split.id}/placements/${registrationId}`, { slotId: slot.id })
    const before = await readings(['/bootstrap', `/history/events/${eventId}`])
    expect((await api.call('admin', 'PATCH', `/allocations/${split.id}`, { shown: true })).status).toBe(200)
    const after = await readings(['/bootstrap', `/history/events/${eventId}`])
    await api.prisma.calendarEvent.delete({ where: { id: eventId } })
    const changed = [...accounts.keys()].filter((name) => before.get(name) !== after.get(name))
    const audience = await told(allocationAudience({ eventId: 'aucun' }))
    // Those who read the whole list are told; the person signed up sees their own place appear.
    expect(changed).toEqual(['admin', 'arrivé', 'attendance', 'events'])
    expect(audience).toEqual(['admin', 'attendance', 'events'])
  })

  it('demande de compte : les admins seulement', async () => {
    const church = await api.prisma.organization.findUniqueOrThrow({ where: { id: 1 } })
    await api.prisma.organization.update({ where: { id: 1 }, data: { acceptsAccountRequests: true } })
    const id = randomUUID()
    const changed = await changedBy(['/bootstrap'], () => api.callAs('', 'POST', '/account-requests', { id, firstName: 'Test', lastName: run, email: `${id}@exemple.fr`, password: randomUUID() }))
    await api.prisma.accountRequest.delete({ where: { id } })
    await api.prisma.creation.delete({ where: { id } })
    await api.prisma.organization.update({ where: { id: 1 }, data: church })
    expect(changed).toEqual(['admin'])
    expect(await told(adminAudience(undefined))).toEqual(changed)
  })

  it('message privé : les deux personnes, et personne d’autre', async () => {
    const [from, to] = [accounts.get('du groupe')!, accounts.get('arrivé')!]
    await api.callAs(to.token, 'PUT', '/directory/me', { listed: true, showPhone: false, showEmail: false, showCity: false, showBirthday: false })
    const invalidate = vi.spyOn(RealtimeGateway.prototype, 'invalidate')
    const changed = await changedBy(['/bootstrap', '/private-messages'], () => api.callAs(from.token, 'POST', '/private-messages', { id: randomUUID(), personId: to.personId, text: 'Bonjour' }))
    const audience = invalidate.mock.calls.at(-1)?.[1]
    invalidate.mockRestore()
    expect(changed).toEqual(['arrivé', 'du groupe'])
    expect(await told(audience!)).toEqual(changed)
  })

  it('message : les membres du groupe et les admins', async () => {
    let sent!: GroupMessage
    const changed = await changedBy(['/bootstrap', `/groups/${ids.group}/messages`, `/history/groups/${ids.group}`], async () => {
      const res = await api.callAs<GroupMessage>(accounts.get('du groupe')!.token, 'POST', `/groups/${ids.group}/messages`, { id: randomUUID(), text: 'Bonjour' })
      sent = res.data
      return res
    })
    expect(changed).toEqual(['admin', 'du groupe'])
    expect(await told(messageAudience(sent))).toEqual(changed)
  })
})
