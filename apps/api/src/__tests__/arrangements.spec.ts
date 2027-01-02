import { ForbiddenException, type ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { describe, expect, it, vi } from 'vitest'
import { RolesGuard } from '../auth/guards'
import { toPlanItem, toSong } from '../common/mappers'
import type * as db from '../generated/prisma/client'
import type { PrismaService } from '../prisma/prisma.service'
import { ArrangementsController, ArrangementsService, CreateArrangementDto, UpdateArrangementDto } from '../services/arrangements.controller'
import type { OpenPositionsService } from '../services/open-positions.controller'
import { PlansController, PlansService } from '../services/plans.controller'
import { SongsService } from '../services/songs.controller'
import { ADMIN } from './users'

const arrangement = (id: string, position: number, key: string): db.Arrangement => ({ id, songId: 's1', name: id, key, tempo: null, link: `https://exemple.fr/${id}`, chart: '', position })
const songRow = (arrangements: db.Arrangement[]) => ({ id: 's1', title: 'Chant inventé', author: '', ccli: '', sections: [], links: [], createdAt: new Date(0), arrangements })
const both = () => [arrangement('a1', 0, 'Sol'), arrangement('a2', 1, 'Mi')]

function service(arrangements: db.Arrangement[] | null) {
  const row = arrangements && songRow(arrangements)
  const tx = {
    $queryRaw: vi.fn(async () => []),
    song: { findUnique: vi.fn(async () => row), findUniqueOrThrow: vi.fn(async () => row), update: vi.fn(async (_: unknown) => row), create: vi.fn(async (_: unknown) => row) },
    arrangement: { create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    planItem: { updateMany: vi.fn() },
  }
  const prisma = { ...tx, $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)) } as unknown as PrismaService
  return { svc: new ArrangementsService(prisma), songs: new SongsService(prisma), tx }
}

describe('toSong', () => {
  it('garde la tonalité et le lien de l’arrangement par défaut, le premier', () => {
    expect(toSong(songRow(both()))).toMatchObject({ key: 'Sol', link: 'https://exemple.fr/a1', arrangements: [{ id: 'a1' }, { id: 'a2' }] })
    expect(toSong(songRow([]))).toMatchObject({ key: '', link: '', arrangements: [] })
  })
})

describe('chant et arrangement par défaut', () => {
  it('crée l’arrangement « Principal » avec le chant', async () => {
    const { songs, tx } = service(both())
    await songs.create(ADMIN, { title: 'A', key: 'Ré', link: 'https://exemple.fr', sections: [{ type: 'refrain', text: 'La joie' }] })
    expect(tx.song.create.mock.calls[0][0]).toMatchObject({ data: { title: 'A', arrangements: { create: { name: 'Principal', key: 'Ré', link: 'https://exemple.fr' } } } })
  })

  it('range la tonalité modifiée dans l’arrangement par défaut, et n’y touche pas sinon', async () => {
    const { songs, tx } = service(both())
    await songs.update('s1', { key: 'La' })
    expect(tx.song.update.mock.calls[0][0]).toMatchObject({ data: { arrangements: { update: { where: { id: 'a1' }, data: { key: 'La' } } } } })
    await songs.update('s1', { title: 'B' })
    expect((tx.song.update.mock.calls[1][0] as { data: object }).data).toEqual({ title: 'B' })
  })
})

describe('ArrangementsService', () => {
  it('ajoute à la fin', async () => {
    const { svc, tx } = service(both())
    await svc.create(ADMIN, 's1', { name: 'Acoustique', key: 'Do' })
    expect(tx.arrangement.create).toHaveBeenCalledWith({ data: { name: 'Acoustique', key: 'Do', songId: 's1', position: 2 } })
  })

  it('place le nouvel arrangement par défaut en premier', async () => {
    const { svc, tx } = service(both())
    await svc.update('s1', 'a2', { isDefault: true })
    expect(tx.arrangement.update).toHaveBeenCalledWith({ where: { id: 'a2' }, data: { position: -1 } })
    await svc.update('s1', 'a1', { isDefault: true, name: 'B' })
    expect(tx.arrangement.update).toHaveBeenLastCalledWith({ where: { id: 'a1' }, data: { name: 'B' } })
  })

  it('garde dans les plans la tonalité de l’arrangement supprimé', async () => {
    const { svc, tx } = service(both())
    await svc.remove('s1', 'a2')
    expect(tx.planItem.updateMany).toHaveBeenCalledWith({ where: { songId: 's1', songKey: null, OR: [{ arrangementId: 'a2' }] }, data: { songKey: 'Mi' } })
    expect(tx.arrangement.delete).toHaveBeenCalledWith({ where: { id: 'a2' } })
  })

  it('protège aussi les plans qui suivent l’arrangement par défaut supprimé', async () => {
    const { svc, tx } = service(both())
    await svc.remove('s1', 'a1')
    expect(tx.planItem.updateMany).toHaveBeenCalledWith({ where: { songId: 's1', songKey: null, OR: [{ arrangementId: 'a1' }, { arrangementId: null }] }, data: { songKey: 'Sol' } })
  })

  it('refuse de supprimer le dernier, un inconnu ou celui d’un chant absent', async () => {
    const last = service([arrangement('a1', 0, 'Sol')])
    await expect(last.svc.remove('s1', 'a1')).rejects.toThrow('Un chant garde au moins un arrangement.')
    await expect(last.svc.remove('s1', 'zz')).rejects.toThrow('Arrangement introuvable')
    await expect(service(null).svc.remove('s1', 'a1')).rejects.toThrow('Chant introuvable')
    expect(last.tx.arrangement.delete).not.toHaveBeenCalled()
  })
})

describe('validation d’un arrangement', () => {
  const errors = async (cls: new () => object, body: object) =>
    (await validate(plainToInstance(cls, body), { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property)

  it('exige un nom et un tempo plausible, garde la grille telle quelle', async () => {
    expect(await errors(CreateArrangementDto, { name: 'Acoustique', key: 'Sol', tempo: 72, link: '', chart: '   Sol\nTexte' })).toEqual([])
    expect(await errors(CreateArrangementDto, { name: ' ' })).toEqual(['name'])
    for (const tempo of [0, 401, 72.5, '72']) expect(await errors(CreateArrangementDto, { name: 'A', tempo })).toEqual(['tempo'])
    expect(await errors(UpdateArrangementDto, { tempo: null })).toEqual([])
    expect(plainToInstance(CreateArrangementDto, { name: 'A', chart: '   Sol\nTexte ' }).chart).toBe('   Sol\nTexte ')
  })

  it('ne permet pas de retirer le choix par défaut ni de changer de chant', async () => {
    expect(await errors(UpdateArrangementDto, { isDefault: false })).toEqual(['isDefault'])
    expect(await errors(UpdateArrangementDto, { songId: 's2', position: 3 })).toEqual(['songId', 'position'])
  })
})

describe('arrangement et tonalité d’un élément du déroulé', () => {
  function plans(item: { kind: string; songId: string | null }) {
    const update = vi.fn(async (_: { data: object }) => ({}))
    const create = vi.fn(async (_: { data: object }) => ({}))
    const prisma = {
      $transaction: async (fn: (tx: unknown) => Promise<unknown>): Promise<unknown> => fn(prisma),
      $queryRaw: async () => [{ id: 'p1' }],
      plan: { findUnique: async () => ({ id: 'p1', serviceTypeId: 't', title: '', series: null, date: new Date(0), items: [], assignments: [] }) },
      planItem: { findUnique: async () => ({ planId: 'p1', ...item }), aggregate: async () => ({ _max: { position: null } }), update, create },
      arrangement: { findUnique: async ({ where }: { where: { id: string } }) => (where.id === 'a1' ? { songId: 's1' } : null) },
    }
    return { svc: new PlansService(prisma as unknown as PrismaService, {} as OpenPositionsService), saved: () => (update.mock.calls[0] ?? create.mock.calls[0])[0].data }
  }

  it('enregistre un choix pour ce jour-là, à l’ajout comme à la modification', async () => {
    const a = plans({ kind: 'song', songId: 's1' })
    await a.svc.updateItem('p1', 'i', { arrangementId: 'a1', songKey: ' La ' })
    expect(a.saved()).toEqual({ arrangementId: 'a1', songKey: 'La' })
    const b = plans({ kind: 'song', songId: null })
    await b.svc.addItem(ADMIN, 'p1', { kind: 'song', title: 'A', durationMin: 4, songId: 's1', arrangementId: 'a1' })
    expect(b.saved()).toMatchObject({ arrangementId: 'a1', songKey: null })
  })

  it('refuse l’arrangement d’un autre chant ou inconnu', async () => {
    await expect(plans({ kind: 'song', songId: 's2' }).svc.updateItem('p1', 'i', { arrangementId: 'a1' })).rejects.toThrow('Cet arrangement n’existe pas pour ce chant.')
    await expect(plans({ kind: 'song', songId: 's1' }).svc.updateItem('p1', 'i', { arrangementId: 'zz' })).rejects.toThrow('Cet arrangement n’existe pas pour ce chant.')
    await expect(plans({ kind: 'song', songId: 's1' }).svc.updateItem('p1', 'i', { songId: null as never, arrangementId: 'a1' })).rejects.toThrow('Cet arrangement')
  })

  it('n’y touche pas quand on change autre chose, et l’efface si le chant ou le type change', async () => {
    const same = plans({ kind: 'song', songId: 's1' })
    await same.svc.updateItem('p1', 'i', { title: 'B', songId: 's1' })
    expect(same.saved()).toEqual({ title: 'B', songId: 's1' })
    const other = plans({ kind: 'song', songId: 's1' })
    await other.svc.updateItem('p1', 'i', { songId: 's2' })
    expect(other.saved()).toMatchObject({ songId: 's2', arrangementId: null, songKey: null })
    const kind = plans({ kind: 'song', songId: 's1' })
    await kind.svc.updateItem('p1', 'i', { kind: 'item' })
    expect(kind.saved()).toMatchObject({ arrangementId: null, songKey: null })
  })

  it('reste lisible quand l’arrangement a été supprimé', () => {
    const row = { id: 'i', planId: 'p1', position: 0, kind: 'song' as const, title: 'A', durationMin: 4, description: null, personId: null, songId: 's1', arrangementId: null, songKey: 'Mi', posture: null, role: null, leadName: null, needs: [], technicalNotes: null, media: [] }
    expect(toPlanItem(row)).toMatchObject({ songId: 's1', arrangementId: undefined, songKey: 'Mi' })
  })
})

describe('droits', () => {
  const guard = new RolesGuard(new Reflector())
  const ctx = (cls: object, handler: unknown, role: string) =>
    ({ getHandler: () => handler, getClass: () => cls, switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }) }) as unknown as ExecutionContext

  it.each([
    ['ajouter', ArrangementsController, ArrangementsController.prototype.create],
    ['modifier', ArrangementsController, ArrangementsController.prototype.update],
    ['supprimer', ArrangementsController, ArrangementsController.prototype.remove],
    ['choisir dans un plan', PlansController, PlansController.prototype.updateItem],
  ])('%s est réservé aux admins', (_, cls, handler) => {
    expect(() => guard.canActivate(ctx(cls, handler, 'member'))).toThrow(ForbiddenException)
    expect(guard.canActivate(ctx(cls, handler, 'admin'))).toBe(true)
  })
})
