import { ForbiddenException, type ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { describe, expect, it, vi } from 'vitest'
import { RolesGuard } from '../auth/guards'
import type { PrismaService } from '../prisma/prisma.service'
import { ImportSongsDto, SongsController, SongsService, takenTitles } from '../services/songs.controller'

const refrain = { type: 'refrain' as const, text: 'Chantons ensemble\nÀ pleine voix' }

function service(titles: string[] = []) {
  const createMany = vi.fn(async ({ data }: { data: unknown[] }) => ({ count: data.length }))
  const createArrangements = vi.fn(async ({ data }: { data: unknown[] }) => ({ count: data.length }))
  const tx = { arrangement: { createMany: createArrangements }, song: { findMany: vi.fn(async () => titles.map((title) => ({ title }))), createMany }, $executeRaw: vi.fn(async () => 1) }
  const prisma = { ...tx, $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)) }
  return { svc: new SongsService(prisma as unknown as PrismaService), createMany, createArrangements, prisma }
}

describe('import de chants', () => {
  it('crée tous les chants en une seule écriture, chacun avec son arrangement', async () => {
    const { svc, createMany, createArrangements, prisma } = service(['Autre chant'])
    expect(await svc.import({ songs: [{ title: 'Été clair', sections: [refrain, { type: 'pont', text: ' ' }] }, { title: 'Joie', sections: [refrain] }] })).toEqual({ created: 2 })
    expect(prisma.$transaction).toHaveBeenCalledTimes(1)
    expect(createMany).toHaveBeenCalledTimes(1)
    expect(createMany.mock.calls[0][0].data).toEqual([
      { id: expect.any(String), title: 'Été clair', sections: [refrain] },
      { id: expect.any(String), title: 'Joie', sections: [refrain] },
    ])
    const ids = createMany.mock.calls[0][0].data.map((s) => (s as { id: string }).id)
    expect(createArrangements.mock.calls[0][0].data).toEqual(ids.map((songId) => ({ songId, name: 'Principal' })))
  })

  it('n’écrit rien si un chant n’a pas de paroles, est illisible ou existe déjà', async () => {
    const { svc, createMany } = service(['Cœur léger'])
    const ok = { title: 'Joie', sections: [refrain] }
    await expect(svc.import({ songs: [ok, { title: 'Vide', sections: [] }] })).rejects.toThrow('« Vide » : Ajoutez au moins une section')
    await expect(svc.import({ songs: [ok, { title: 'Nul', sections: [{ type: 'autre', text: 'a\0b' }] }] })).rejects.toThrow('« Nul » : texte illisible')
    await expect(svc.import({ songs: [ok, { title: 'COEUR  leger !', sections: [refrain] }] })).rejects.toThrow('« COEUR  leger ! »')
    expect(createMany).not.toHaveBeenCalled()
  })

  it('accepte un doublon confirmé et repère les doublons dans la liste', () => {
    expect(takenTitles([{ title: 'Joie', allowDuplicate: true }], ['joie'])).toEqual([])
    expect(takenTitles([{ title: 'Joie' }, { title: 'JOIE' }], [])).toEqual(['JOIE'])
    expect(takenTitles([{ title: '?!' }, { title: '…' }], [])).toEqual([])
  })

  it('limite le nombre de chants et valide chacun', async () => {
    const errors = async (body: object) => (await validate(plainToInstance(ImportSongsDto, body), { whitelist: true, forbidNonWhitelisted: true })).length
    const songs = (n: number) => ({ songs: Array.from({ length: n }, () => ({ title: 'A', sections: [refrain] })) })
    expect(await errors(songs(100))).toBe(0)
    expect(await errors(songs(101))).toBe(1)
    expect(await errors(songs(0))).toBe(1)
    expect(await errors({ songs: [{ title: ' ', sections: [refrain] }] })).toBe(1)
    expect(await errors({ songs: [{ title: 'A', sections: [refrain], id: 'x' }] })).toBe(1)
  })

  it('est réservé aux admins', () => {
    const guard = new RolesGuard(new Reflector())
    const ctx = (role: string) =>
      ({ getHandler: () => SongsController.prototype.importSongs, getClass: () => SongsController, switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }) }) as unknown as ExecutionContext
    expect(() => guard.canActivate(ctx('member'))).toThrow(ForbiddenException)
    expect(guard.canActivate(ctx('admin'))).toBe(true)
  })
})
