/** Une salle entière se connecte : les mots de passe ne doivent pas prendre tous les fils de Node, dont dépend le reste. */
import { lookup } from 'node:dns/promises'
import { expect, it } from 'vitest'
import { AuthService } from '../auth/auth.service'
import { hashPassword, verifyPassword } from '../auth/passwords'
import type { PrismaService } from '../prisma/prisma.service'

it('pendant vingt connexions, la recherche d’une adresse n’attend pas derrière les mots de passe', async () => {
  const user = { id: 'u1', passwordHash: await hashPassword('bon'), tokenVersion: 0 }
  const prisma = { $transaction: async () => user, user: { update: async () => user } } as unknown as PrismaService
  const auth = new AuthService(prisma, { signAsync: async () => 'jeton' } as never)
  let signedIn = 0
  const logins = Array.from({ length: 20 }, () => auth.login('x@exemple.fr', 'bon').then(() => signedIn++))
  // Once they have all started.
  await new Promise((resolve) => setTimeout(resolve, 20))
  // Same threads as the opening of a connection to the database.
  await lookup('localhost')
  expect(signedIn).toBeLessThan(5)
  await Promise.all(logins)
})

it('un mot de passe refusé ou un hash illisible rend sa place', async () => {
  const hash = await hashPassword('bon')
  const results = await Promise.allSettled([...Array.from({ length: 6 }, () => verifyPassword('illisible', 'x')), verifyPassword(hash, 'faux'), verifyPassword(hash, 'bon')])
  expect(results.slice(-2)).toEqual([{ status: 'fulfilled', value: false }, { status: 'fulfilled', value: true }])
})
