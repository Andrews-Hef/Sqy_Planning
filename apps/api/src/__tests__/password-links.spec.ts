import { JwtService } from '@nestjs/jwt'
import * as argon2 from 'argon2'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthService } from '../auth/auth.service'
import { hashToken } from '../auth/tokens'
import type * as db from '../generated/prisma/client'
import type { PrismaService } from '../prisma/prisma.service'

/** One account, with a reset link not used yet. */
let user: db.User
const LINK = 'jeton-de-test'

const prisma = {
  user: {
    findUnique: async ({ where }: { where: { id?: string; inviteTokenHash?: string } }) =>
      where.id === user.id || (where.inviteTokenHash && where.inviteTokenHash === user.inviteTokenHash) ? { ...user, person: { firstName: 'Léa' } } : null,
    update: async ({ data }: { data: Omit<Partial<db.User>, 'tokenVersion'> & { tokenVersion?: { increment: number } } }) => {
      const { tokenVersion, ...rest } = data
      user = { ...user, ...rest, tokenVersion: user.tokenVersion + (tokenVersion?.increment ?? 0) }
      return user
    },
  },
}
const auth = new AuthService(prisma as unknown as PrismaService, new JwtService())

beforeEach(async () => {
  vi.stubEnv('JWT_ACCESS_SECRET', 'acces')
  vi.stubEnv('JWT_REFRESH_SECRET', 'rafraichissement')
  user = {
    id: 'u1',
    email: 'lea@exemple.fr',
    passwordHash: await argon2.hash('ancien-passe'),
    role: 'member',
    personId: 'p1',
    tokenVersion: 0,
    inviteTokenHash: hashToken(LINK),
    inviteExpiresAt: new Date(Date.now() + 3600_000),
    lastLoginAt: null,
    createdAt: new Date(),
  }
})

describe('lien en attente', () => {
  it('ne marche plus après un changement de mot de passe', async () => {
    expect(await auth.linkInfo(LINK)).toMatchObject({ kind: 'reset' })
    await auth.changePassword('u1', 'ancien-passe', 'nouveau-passe')
    await expect(auth.linkInfo(LINK)).rejects.toThrow('Ce lien n’est plus valide')
    await expect(auth.acceptLink(LINK, 'autre-passe')).rejects.toThrow('Ce lien n’est plus valide')
    expect(await argon2.verify(user.passwordHash!, 'nouveau-passe')).toBe(true)
  })

  it('reste valable quand le changement est refusé', async () => {
    await expect(auth.changePassword('u1', 'faux', 'nouveau-passe')).rejects.toThrow('Mot de passe actuel incorrect')
    expect(await auth.linkInfo(LINK)).toMatchObject({ kind: 'reset' })
  })

  it('ne sert qu’une fois, et coupe les autres sessions', async () => {
    await auth.acceptLink(LINK, 'nouveau-passe')
    expect(user.tokenVersion).toBe(1)
    await expect(auth.acceptLink(LINK, 'encore-un-passe')).rejects.toThrow('Ce lien n’est plus valide')
  })
})
