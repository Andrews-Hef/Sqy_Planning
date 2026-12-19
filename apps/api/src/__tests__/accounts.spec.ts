import { describe, expect, it } from 'vitest'
import { toAccount } from '../accounts/accounts.controller'
import { hashToken, newLinkToken } from '../auth/tokens'
import type * as db from '../generated/prisma/client'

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

describe('jetons de lien', () => {
  it('stocke seulement le hash, qui correspond au jeton', () => {
    const { token, hash } = newLinkToken()
    expect(token).not.toBe(hash)
    expect(hashToken(token)).toBe(hash)
    expect(token.length).toBeGreaterThanOrEqual(40)
  })
})
