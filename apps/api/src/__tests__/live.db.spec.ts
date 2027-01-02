/**
 * Le suivi du déroulé en direct, contre une vraie base et par les routes : qui le mène, un double appui,
 * un moment supprimé ou déplacé, la fin et la relance.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run live.db
 */
import type { Plan, ServiceType } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startApi, type Who } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `direct-${Date.now()}`

describe.skipIf(!url)('déroulé en direct, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let type: ServiceType

  const ok = async <T = Plan>(who: Who, method: string, path: string, body?: unknown) => {
    const res = await api.call<T>(who, method, path, body)
    expect(res.status, res.text).toBeLessThan(300)
    return res.data
  }
  const newPlan = (date = new Date()) => ok('admin', 'POST', '/plans', { serviceTypeId: type.id, title: RUN, date: date.toISOString() })
  const start = (plan: Plan) => ok('admin', 'POST', `/plans/${plan.id}/live/start`, {})
  const move = (plan: Plan, from: string, direction = 1) => ok('admin', 'POST', `/plans/${plan.id}/live/move`, { from, direction })
  const stop = (plan: Plan) => ok('admin', 'POST', `/plans/${plan.id}/live/stop`, {})
  const titles = (plan: Plan) => plan.items.find((it) => it.id === plan.live?.itemId)?.title

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    const template = [
      { kind: 'header', title: 'Ouverture', durationMin: 0 },
      { kind: 'item', title: 'Accueil', durationMin: 5 },
      { kind: 'header', title: 'Louange', durationMin: 0 },
      { kind: 'item', title: 'Chant', durationMin: 10 },
      { kind: 'item', title: 'Prière', durationMin: 5 },
      { kind: 'item', title: 'Message', durationMin: 30 },
    ]
    type = await ok<ServiceType>('admin', 'POST', '/service-types', { name: RUN, defaultTime: '09:30', defaultWeekday: 6, category: 'culte', template })
  })
  afterAll(async () => {
    await api.prisma.plan.deleteMany({ where: { title: RUN } })
    await api.prisma.serviceType.deleteMany({ where: { name: RUN } })
    await api.stop()
  })

  it('commence au premier moment et passe les titres', async () => {
    const plan = await newPlan()
    const started = await start(plan)
    expect(titles(started)).toBe('Accueil')
    expect(started.live!.startedAt).toBe(started.live!.itemStartedAt)
    expect((await start(plan)).live).toEqual(started.live)
    const next = await move(plan, started.live!.itemId!)
    expect(titles(next)).toBe('Chant')
    const back = await move(plan, next.live!.itemId!, -1)
    expect(titles(back)).toBe('Accueil')
    // « Suivant » pressed by mistake: the moment goes on from its real start, or the service would look late.
    expect(back.live!.itemStartedAt).toBe(started.live!.itemStartedAt)
  })

  it('revenir de deux moments redémarre le chrono du second', async () => {
    const plan = await newPlan()
    const first = (await start(plan)).live!
    const second = (await move(plan, first.itemId!)).live!
    const third = (await move(plan, second.itemId!)).live!
    const back = (await move(plan, third.itemId!, -1)).live!
    expect(back.itemStartedAt).toBe(second.itemStartedAt)
    expect(Date.parse((await move(plan, back.itemId!, -1)).live!.itemStartedAt)).toBeGreaterThan(Date.parse(third.itemStartedAt))
  })

  it('deux appuis en même temps n’avancent que d’un moment', async () => {
    const plan = await newPlan()
    const from = (await start(plan)).live!.itemId!
    const [a, b] = await Promise.all([move(plan, from), move(plan, from)])
    expect([titles(a), titles(b)]).toEqual(['Chant', 'Chant'])
    // Late, from the former moment: the answer brings the screen up to date.
    expect(titles(await move(plan, from))).toBe('Chant')
  })

  it('un moment supprimé en cours laisse la place au suivant, ou au précédent', async () => {
    const plan = await newPlan()
    const live = await move(plan, (await start(plan)).live!.itemId!)
    const after = await ok('admin', 'DELETE', `/plans/${plan.id}/items/${live.live!.itemId}`)
    expect(titles(after)).toBe('Prière')
    const last = await move(plan, after.live!.itemId!)
    expect(titles(await ok('admin', 'DELETE', `/plans/${plan.id}/items/${last.live!.itemId}`))).toBe('Prière')
  })

  it('un moment déplacé reste en cours, et la suite part de sa nouvelle place', async () => {
    const plan = await newPlan()
    const live = await move(plan, (await start(plan)).live!.itemId!)
    const moved = await ok('admin', 'POST', `/plans/${plan.id}/items/${live.live!.itemId}/move`, { direction: 1 })
    expect(titles(moved)).toBe('Chant')
    expect(titles(await move(plan, moved.live!.itemId!))).toBe('Message')
  })

  it('se termine, ne bouge plus, et se relance là où on en était', async () => {
    const plan = await newPlan()
    const from = (await start(plan)).live!.itemId!
    const ended = await stop(plan)
    expect(ended.live!.endedAt).toBeDefined()
    expect((await move(plan, from)).live).toEqual(ended.live)
    expect((await start(plan)).live).toEqual({ ...ended.live, endedAt: undefined })
  })

  it('n’est possible que le jour du culte, et repart de zéro quand le culte change de jour', async () => {
    const later = new Date(Date.now() + 7 * 86_400_000)
    expect((await api.call('admin', 'POST', `/plans/${(await newPlan(later)).id}/live/start`, {})).status).toBe(400)
    const plan = await newPlan()
    await start(plan)
    expect((await ok('admin', 'PATCH', `/plans/${plan.id}`, { date: later.toISOString() })).live).toBeUndefined()
  })

  it('un membre le suit sans pouvoir le mener', async () => {
    const plan = await newPlan()
    const live = (await start(plan)).live!
    for (const [path, body] of [['start', {}], ['move', { from: live.itemId, direction: 1 }], ['stop', {}]] as const) {
      expect((await api.call('member', 'POST', `/plans/${plan.id}/live/${path}`, body)).status).toBe(403)
    }
    const data = await ok<{ plans: Plan[] }>('member', 'GET', '/bootstrap')
    expect(data.plans.find((p) => p.id === plan.id)!.live).toEqual(live)
  })
})
