import { describe, expect, it } from 'vitest'
import { AccountsService, toAccount } from '../accounts/accounts.controller'
import { hashToken, newLinkToken } from '../auth/tokens'
import * as db from '../generated/prisma/client'
import type { PrismaService } from '../prisma/prisma.service'

const user = (patch: Partial<db.User> = {}): db.User => ({
  id: 'u1',
  email: 'lea@exemple.fr',
  passwordHash: null,
  role: 'member',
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
    const service = new AccountsService({ person: { findUnique: async () => ({ id: 'p1' }) }, user: { create } } as unknown as PrismaService)
    await expect(service.create({ personId: 'p1', email: 'lea@exemple.fr', role: 'member' })).rejects.toThrow(message)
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
