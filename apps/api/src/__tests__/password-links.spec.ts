import { JwtService } from '@nestjs/jwt'
import * as argon2 from 'argon2'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthService } from '../auth/auth.service'
import { hashToken } from '../auth/tokens'
import type * as db from '../generated/prisma/client'
import type { PrismaService } from '../prisma/prisma.service'

/** One account, with a reset link not used yet. */
let user: db.User & { accessRoles: { permissions: string[] }[] }
const LINK = 'jeton-de-test'

const prisma = {
  user: {
    findUnique: async ({ where }: { where: { id?: string; email?: string; inviteTokenHash?: string } }) =>
      where.id === user.id || where.email === user.email || (where.inviteTokenHash && where.inviteTokenHash === user.inviteTokenHash) ? { ...user, person: { firstName: 'Léa' } } : null,
    update: async ({ data }: { data: Omit<Partial<db.User>, 'tokenVersion'> & { tokenVersion?: { increment: number } } }) => {
      const { tokenVersion, ...rest } = data
      user = { ...user, ...rest, tokenVersion: user.tokenVersion + (tokenVersion?.increment ?? 0) }
      return user
    },
    updateMany: async ({ where, data }: { where: { inviteTokenHash: string }; data: Parameters<typeof prisma.user.update>[0]['data'] }) => {
      if (where.inviteTokenHash !== user.inviteTokenHash) return { count: 0 }
      await prisma.user.update({ data })
      return { count: 1 }
    },
    findUniqueOrThrow: async () => user,
  },
}
const database = { ...prisma, $transaction: (read: (tx: typeof prisma) => unknown) => read(prisma) }
const jwt = new JwtService()
const auth = new AuthService(database as unknown as PrismaService, jwt)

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
    accessRoles: [],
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

  it('ne sert qu’une fois, même ouvert par plusieurs personnes au même moment', async () => {
    const passwords = ['premier-passe', 'deuxieme-passe', 'troisieme-passe']
    const answers = await Promise.allSettled(passwords.map((password) => auth.acceptLink(LINK, password)))
    expect(answers.map((a) => a.status).sort()).toEqual(['fulfilled', 'rejected', 'rejected'])
    expect(user.tokenVersion).toBe(1)
    expect(await argon2.verify(user.passwordHash!, passwords[answers.findIndex((a) => a.status === 'fulfilled')])).toBe(true)
  })
})


describe('droits de la session', () => {
  it('renvoie les droits effectifs à la connexion, au changement de mot de passe, au rafraîchissement et par lien', async () => {
    user.accessRoles = [{ permissions: ['teams', 'songs', 'unknown'] }, { permissions: ['songs', 'planning'] }]
    const expected = ['planning', 'songs', 'teams']
    const login = await auth.login(user.email, 'ancien-passe')
    expect(login.user.permissions).toEqual(expected)
    expect(jwt.decode(login.accessToken)).not.toHaveProperty('permissions')
    expect((await auth.refresh(login.refreshToken)).user.permissions).toEqual(expected)
    expect((await auth.acceptLink(LINK, 'nouveau-passe')).user.permissions).toEqual(expected)
    expect((await auth.changePassword(user.id, 'nouveau-passe', 'autre-passe')).user.permissions).toEqual(expected)
  })

  it('relit les droits et la version du compte, et ne lit aucun droit dans le jeton', async () => {
    const forgedPermissions = jwt.sign({ sub: user.id, ver: 0, permissions: ['giving', 'songs'] }, { secret: 'rafraichissement' })
    expect((await auth.refresh(forgedPermissions)).user.permissions).toBeUndefined()
    user.accessRoles = [{ permissions: ['forms'] }]
    user.tokenVersion++
    await expect(auth.refresh(forgedPermissions)).rejects.toThrow('Session expirée')
    const login = await auth.login(user.email, 'ancien-passe')
    expect(login.user.permissions).toEqual(['forms'])
    user.role = 'admin'
    user.tokenVersion++
    expect((await auth.login(user.email, 'ancien-passe')).user.permissions).toBeUndefined()
  })
})
