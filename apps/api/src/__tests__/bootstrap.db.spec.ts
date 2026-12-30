/**
 * Ce que GET /bootstrap envoie, contre une vraie base : les célébrations et les fiches, pour un admin et pour un membre.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run bootstrap.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { AssignmentStatus, BootstrapData } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { plansSince } from '../services/rules'
import { startApi, type Who } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const HOUR = 3_600_000

describe.skipIf(!url)('GET /bootstrap, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  const load = async (who: Who) => (await api.call<BootstrapData>(who, 'GET', '/bootstrap')).data
  /** Titles of this test's plans, without the prefix. */
  const plansOf = async (who: Who) => (await load(who)).plans.filter((p) => p.title.startsWith(RUN)).map((p) => p.title.slice(RUN.length + 1))

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    const { id: serviceTypeId } = await api.prisma.serviceType.create({ data: { name: RUN, defaultTime: '10:00', sortOrder: 999, template: [] } })
    const { id: teamId } = await api.prisma.team.create({ data: { name: RUN, tag: RUN, positions: ['a'], sortOrder: 999 } })
    const plan = (title: string, hours: number, on: { personId: string; status: AssignmentStatus }[] = []) =>
      api.prisma.plan.create({ data: { serviceTypeId, title: `${RUN} ${title}`, date: new Date(Date.now() + hours * HOUR), assignments: { create: on.map((a) => ({ ...a, teamId, position: 'a' })) } } })
    const { member, admin } = api.ids
    await plan('ancien', -24 * 100, [{ personId: admin, status: 'confirmed' }])
    await plan('ancien servi', -24 * 90, [{ personId: member, status: 'confirmed' }, { personId: admin, status: 'declined' }])
    await plan('ancien refusé', -24 * 80, [{ personId: member, status: 'declined' }])
    await plan('avant-hier', -48)
    await plan('en cours', -1)
    await plan('à venir', 24)
  })
  afterAll(async () => {
    await api.prisma.plan.deleteMany({ where: { title: { startsWith: RUN } } })
    await api.prisma.team.deleteMany({ where: { name: RUN } })
    await api.prisma.serviceType.deleteMany({ where: { name: RUN } })
    await api.stop()
  })

  it('célébrations : un membre reçoit celles à venir, du dernier jour, et toutes celles où il est affecté', async () => {
    expect(await plansOf('member')).toEqual(['ancien servi', 'ancien refusé', 'en cours', 'à venir'])
  })

  it('célébrations : un admin reçoit celles depuis le mois dernier, et toutes celles où il est affecté', async () => {
    expect(await plansOf('admin')).toEqual(['ancien', 'ancien servi', 'avant-hier', 'en cours', 'à venir'])
    expect((await load('admin')).plansSince).toBe(plansSince())
    expect(await load('member')).not.toHaveProperty('plansSince')
  })

  it('fiches : un membre reçoit la sienne, et seulement le nom et le statut des autres', async () => {
    const { people } = await load('member')
    expect(people.find((p) => p.id === api.ids.member)).toMatchObject({ gender: 'F', joinedAt: '2026-01-01', email: '' })
    const others = people.filter((p) => p.id !== api.ids.member)
    expect(new Set(others.flatMap((p) => Object.keys(p)))).toEqual(new Set(['id', 'firstName', 'lastName', 'status']))
    expect(others.map((p) => p.id)).toContain(api.ids.admin)
    expect((await load('admin')).people.find((p) => p.id === api.ids.member)).toMatchObject({ gender: 'F', joinedAt: '2026-01-01' })
  })
})
