import { ConflictException, Logger } from '@nestjs/common'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createOnce, isReplay } from '../common/once'
import { seriesIds } from '../groups/meetings.controller'
import type { PrismaService } from '../prisma/prisma.service'
import { creationTable } from './creations'
import { ADMIN } from './users'

const other = { ...ADMIN, id: 'u-autre' }

let rows: Map<string, { id: string; title: string }>
let creation: ReturnType<typeof creationTable>
let create: ReturnType<typeof vi.fn<() => Promise<{ id: string; title: string }>>>
beforeEach(() => {
  rows = new Map()
  creation = creationTable()
  create = vi.fn()
})
afterEach(() => vi.restoreAllMocks())

function send(request: { id?: string; title: string; place?: object }, { user = ADMIN, kind = 'task' as 'task' | 'song' } = {}) {
  const prisma = { creation, $transaction: (fn: (tx: unknown) => unknown) => fn({ creation }) } as unknown as PrismaService
  create.mockImplementation(async () => {
    const row = { id: request.id ?? `gen-${rows.size}`, title: request.title }
    rows.set(row.id, row)
    return { ...row }
  })
  return createOnce(prisma, { user, kind, request }, create, async (_, id) => rows.get(id) ?? null)
}

describe('createOnce', () => {
  it('le second envoi rend l’élément créé, sans rien écrire', async () => {
    const first = await send({ id: 'a', title: 'x' })
    const second = await send({ id: 'a', title: 'x' })
    expect(second).toEqual(first)
    expect(create).toHaveBeenCalledOnce()
    expect([isReplay(first), isReplay(second)]).toEqual([false, true])
  })

  it('l’ordre des champs ne compte pas', async () => {
    await send({ id: 'a', title: 'x', place: { b: [1, { d: 1, c: 2 }], a: undefined } })
    expect(isReplay(await send({ place: { b: [1, { c: 2, d: 1 }] }, title: 'x', id: 'a' }))).toBe(true)
  })

  it('sans identifiant, chaque envoi crée', async () => {
    await send({ title: 'x' })
    expect(isReplay(await send({ title: 'x' }))).toBe(false)
    expect(rows.size).toBe(2)
  })

  it('identifiant pris par quelqu’un d’autre ou par autre chose : même refus, qui ne dit rien', async () => {
    await send({ id: 'a', title: 'secret' })
    const refusals = [send({ id: 'a', title: 'secret' }, { user: other }), send({ id: 'a', title: 'secret' }, { kind: 'song' })]
    for (const r of refusals) await expect(r).rejects.toEqual(new ConflictException('Cet élément existe déjà.'))
    expect(create).toHaveBeenCalledOnce()
  })

  it('supprimé depuis : l’auteur apprend que son premier envoi avait marché, rien ne revient', async () => {
    await send({ id: 'a', title: 'x' })
    rows.clear()
    await expect(send({ id: 'a', title: 'x' })).rejects.toThrow('Votre premier envoi a bien été enregistré, mais ce qu’il avait créé a été supprimé')
    expect(create).toHaveBeenCalledOnce()
  })

  it('contenu changé entre deux envois : refus qui le dit, plutôt que de perdre les changements en silence', async () => {
    await send({ id: 'a', title: 'x' })
    await expect(send({ id: 'a', title: 'y' })).rejects.toThrow('sans vos derniers changements')
    expect(rows.get('a')?.title).toBe('x')
  })

  it('effacer les anciennes créations ne fait jamais échouer la création', async () => {
    const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined)
    creation.deleteMany = async () => { throw new Error('base arrêtée') }
    await expect(send({ id: 'a', title: 'x' })).resolves.toMatchObject({ id: 'a' })
    await vi.waitFor(() => expect(log).toHaveBeenCalledOnce())
  })
})

describe('seriesIds', () => {
  it('toujours les mêmes, tous différents, le premier choisi par l’application', () => {
    const ids = seriesIds('7f7f7f7f-0000-4000-8000-000000000000', 12)
    expect(ids).toEqual(seriesIds(ids[0], 12))
    expect(new Set(ids).size).toBe(12)
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[48][0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(seriesIds('7f7f7f7f-0000-4000-8000-000000000001', 2)[1]).not.toBe(ids[1])
  })
})
