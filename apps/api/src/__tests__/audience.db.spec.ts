/**
 * Qui le temps réel prévient d'un pointage ou d'un message : exactement les comptes dont une lecture change.
 * Ignoré sans TEST_DATABASE_URL (la CI n'a pas de base). La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run audience.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { CheckIn, GroupMessage } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PERMISSIONS } from '../access-roles/rules'
import type { Prisma } from '../generated/prisma/client'
import { checkInAudience, messageAudience } from '../realtime/audience'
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

  it('pointage : la personne arrivée et ceux qui gèrent les présences', async () => {
    const { personId } = accounts.get('arrivé')!
    let made!: CheckIn
    const changed = await changedBy(['/bootstrap', '/history/plans', '/stats?from=2026-01-01&to=2026-12-31', `/history/events/${ids.event}`, `/history/people/${personId}`], async () => {
      const res = await api.call<CheckIn>('admin', 'POST', '/check-ins', { id: randomUUID(), personId, eventId: ids.event, eventName: run, date: new Date().toISOString() })
      made = res.data
      return res
    })
    expect(changed).toEqual(['admin', 'arrivé', 'attendance'])
    expect(await told(checkInAudience(made))).toEqual(changed)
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
