import { describe, expect, it } from 'vitest'
import type { PrismaService } from '../prisma/prisma.service'
import type { OpenPositionsService } from '../services/open-positions.controller'
import { PlansService } from '../services/plans.controller'
import { ADMIN } from './users'

/** One plan whose items are given in order. The row lock really makes transactions wait. */
function setup(...ids: string[]) {
  let items = ids.map((id, position) => ({ id, planId: 'p1', kind: 'item', songId: null, position }))
  let running = 0
  let queue = Promise.resolve()
  const planItem = {
    findUnique: async ({ where }: { where: { id: string } }) => items.find((i) => i.id === where.id) ?? null,
    findMany: async () => items.map((i) => ({ ...i })).sort((a, b) => a.position - b.position),
    aggregate: async () => ({ _max: { position: Math.max(...items.map((i) => i.position)) } }),
    create: async ({ data }: { data: { title: string; position: number } }) => void items.push({ id: data.title, planId: 'p1', kind: 'item', songId: null, position: data.position }),
    delete: async ({ where }: { where: { id: string } }) => void (items = items.filter((i) => i.id !== where.id)),
    /** A transaction has a single connection: pg refuses a second query while one is running. */
    update: async ({ where, data }: { where: { id: string }; data: { position: number } }) => {
      expect(++running).toBe(1)
      await new Promise((resolve) => setTimeout(resolve))
      items.find((i) => i.id === where.id)!.position = data.position
      running--
    },
  }
  const plan = { findUnique: async () => ({ id: 'p1', serviceTypeId: 't', title: '', series: null, date: new Date(0), items: [], assignments: [] }) }
  const prisma = {
    plan,
    planItem,
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      let release = () => {}
      const $queryRaw = async () => {
        const before = queue
        queue = new Promise((resolve) => (release = resolve))
        await before
        return [{ id: 'p1' }]
      }
      try {
        return await fn({ plan, planItem, $queryRaw })
      } finally {
        release()
      }
    },
  }
  const order = () => {
    const sorted = [...items].sort((a, b) => a.position - b.position)
    expect(sorted.map((i) => i.position)).toEqual(sorted.map((_, i) => i))
    return sorted.map((i) => i.id).join('')
  }
  return { svc: new PlansService(prisma as unknown as PrismaService, {} as OpenPositionsService), order }
}

describe('ordre du déroulé', () => {
  it('déplace un élément d’une place, sans sortir du déroulé', async () => {
    const { svc, order } = setup('a', 'b', 'c')
    await svc.moveItem('p1', 'a', { direction: 1 })
    expect(order()).toBe('bac')
    await svc.moveItem('p1', 'b', { direction: -1 })
    await svc.moveItem('p1', 'c', { direction: 1 })
    expect(order()).toBe('bac')
  })

  it('des changements au même instant s’appliquent l’un après l’autre, sans place en double', async () => {
    const { svc, order } = setup('a', 'b', 'c', 'd')
    const added = (title: string) => svc.addItem(ADMIN, 'p1', { kind: 'item', title, durationMin: 1 })
    await Promise.all([svc.moveItem('p1', 'a', { direction: 1 }), svc.moveItem('p1', 'a', { direction: 1 }), svc.removeItem('p1', 'd'), added('e'), added('f')])
    expect(order()).toBe('bcaef')
  })
})
