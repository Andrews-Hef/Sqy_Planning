import { describe, expect, it, vi } from 'vitest'
import { AccountsService, toAccount } from '../accounts/accounts.controller'
import { hashToken, newLinkToken } from '../auth/tokens'
import * as db from '../generated/prisma/client'
import type { PrismaService } from '../prisma/prisma.service'

const user = (patch: Partial<db.User> = {}): db.User => ({
  id: 'u1',
  email: 'lea@exemple.fr',
  passwordHash: null,
  role: 'member',
  seesDonations: false,
  seesPastoral: false,
  personId: 'p1',
  tokenVersion: 0,
  inviteTokenHash: 'h',
  inviteExpiresAt: new Date(Date.now() + 3600_000),
  lastLoginAt: null,
  createdAt: new Date(),
  ...patch,
})

describe('toAccount', () => {
  it('un compte sans mot de passe est « invité » avec la date d’expiration du lien', () => {
    const a = toAccount(user())
    expect(a.status).toBe('invited')
    expect(a.linkExpiresAt).toBeDefined()
  })

  it('un lien expiré n’est pas exposé', () => {
    expect(toAccount(user({ inviteExpiresAt: new Date(Date.now() - 1000) })).linkExpiresAt).toBeUndefined()
  })

  it('renvoie les identifiants des rôles attribués, dans un ordre stable', () => {
    expect(toAccount(user()).accessRoleIds).toEqual([])
    expect(toAccount({ ...user(), accessRoles: [{ id: 'b' }, { id: 'a' }] }).accessRoleIds).toEqual(['a', 'b'])
  })

  it('n’expose jamais le hash du mot de passe ni du jeton', () => {
    const a = toAccount(user({ passwordHash: 'secret' }))
    expect(a.status).toBe('active')
    expect(JSON.stringify(a)).not.toMatch(/secret|inviteTokenHash|"h"/)
  })
})

describe('créer un accès', () => {
  it.each([
    ['users_personId_key', 'Cette personne a déjà un accès'],
    ['users_email_key', 'Cette adresse e-mail est déjà utilisée par un autre compte'],
  ])('dit ce qui existe déjà (%s)', async (index, message) => {
    const meta = { modelName: 'User', driverAdapterError: { cause: { kind: 'UniqueConstraintViolation', constraint: { index } } } }
    const create = async () => Promise.reject(new db.Prisma.PrismaClientKnownRequestError('Unique', { code: 'P2002', clientVersion: 'x', meta }))
    const prisma = {
      $transaction: async (fn: (tx: unknown) => Promise<unknown>): Promise<unknown> => fn(prisma),
      $queryRaw: async () => [],
      person: { findUnique: async () => ({ id: 'p1' }) },
      user: { create, findUnique: async () => (index === 'users_personId_key' ? { passwordHash: 'x' } : null) },
    }
    const service = new AccountsService(prisma as unknown as PrismaService)
    await expect(service.create({ personId: 'p1', email: 'lea@exemple.fr', role: 'member' })).rejects.toThrow(message)
  })
})

describe('retirer des droits', () => {
  /** `others`: active admins besides the account being changed. */
  function setup(others: number) {
    const row = user({ id: 'u2', personId: 'p2', role: 'admin', passwordHash: 'x' })
    const write = vi.fn(async () => ({ ...row, role: 'member' as const }))
    const prisma = {
      $transaction: async (fn: (tx: unknown) => Promise<unknown>): Promise<unknown> => fn(prisma),
      $queryRaw: async () => [],
      user: { findUnique: async () => row, count: async () => others, update: write, delete: write },
      task: { updateMany: async () => ({ count: 0 }) },
      automation: { updateMany: async () => ({ count: 0 }) },
      pathwayFollowUp: { updateMany: async () => ({ count: 0 }) },
    }
    return { service: new AccountsService(prisma as unknown as PrismaService), write }
  }
  const actor = { id: 'u1', email: 'a@exemple.fr', role: 'admin', personId: 'p1' } as const

  it('garde toujours un administrateur, même si deux admins se retirent leurs droits au même instant', async () => {
    const { service, write } = setup(0)
    await expect(service.update(actor, 'u2', { role: 'member' })).rejects.toThrow('Il doit rester au moins un administrateur.')
    await expect(service.remove(actor, 'u2')).rejects.toThrow('Il doit rester au moins un administrateur.')
    expect(write).not.toHaveBeenCalled()
  })

  it('laisse faire quand il en reste un autre', async () => {
    const { service } = setup(1)
    expect(await service.update(actor, 'u2', { role: 'member' })).toMatchObject({ role: 'member' })
    await expect(service.remove(actor, 'u2')).resolves.toBeUndefined()
  })
})

describe('jetons de lien', () => {
  it('stocke seulement le hash, qui correspond au jeton', () => {
    const { token, hash } = newLinkToken()
    expect(token).not.toBe(hash)
    expect(hashToken(token)).toBe(hash)
    expect(token.length).toBeGreaterThanOrEqual(40)
  })
})
