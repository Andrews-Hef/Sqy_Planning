/** Toute une salle recharge en même temps, plus vite que le serveur ne répond. */
import type { AuthUser } from '@rassemble/shared'
import { expect, it } from 'vitest'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import type { OrganizationService } from '../organization/organization.controller'
import type { PrismaService } from '../prisma/prisma.service'

const user = (id: string, permissions?: AuthUser['permissions']): AuthUser => ({ id, personId: id, email: `${id}@exemple.fr`, role: 'member', ...(permissions && { permissions }) })
/** Lets everything that can go on without the database do so. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 5))

/** Every table is empty. `started`: whose data is being read, in order; each load stops at its first query until `answer()`. */
function crowd() {
  const started: string[] = []
  let blocked: (() => void)[] = []
  const table = { findMany: async () => [], groupBy: async () => [] }
  const assignment = {
    findMany: async ({ where }: { where: { personId: string } }) => {
      started.push(where.personId)
      await new Promise<void>((resolve) => blocked.push(resolve))
      return []
    },
  }
  const prisma = new Proxy({}, { get: (_, name) => (name === '$queryRaw' ? async () => [] : name === 'assignment' ? assignment : table) }) as unknown as PrismaService
  const service = new BootstrapService(prisma, { get: async () => ({}) } as unknown as OrganizationService)
  const answer = async () => {
    const now = blocked
    blocked = []
    for (const go of now) go()
    await settle()
  }
  return { service, started, answer }
}

it('quatre chargements à la fois, les autres dans l’ordre d’arrivée', async () => {
  const { service, started, answer } = crowd()
  const all = Promise.all(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => service.load(user(id))))
  await settle()
  expect(started).toEqual(['a', 'b', 'c', 'd'])
  await answer()
  expect(started).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
  await answer()
  expect((await all).map((data) => data.currentUserId)).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
})

it('un téléphone qui redemande pendant qu’il attend ne compte qu’une fois, et reçoit la réponse', async () => {
  const { service, started, answer } = crowd()
  const others = Promise.all(['a', 'b', 'c', 'd'].map((id) => service.load(user(id))))
  const again = Promise.all([1, 2, 3].map(() => service.load(user('e'))))
  await settle()
  await answer()
  await answer()
  expect(started).toEqual(['a', 'b', 'c', 'd', 'e'])
  expect((await again).map((data) => data.currentUserId)).toEqual(['e', 'e', 'e'])
  await others
})

it('jamais une lecture déjà commencée, ni celle d’un compte dont les droits ont changé', async () => {
  const { service, started, answer } = crowd()
  const first = service.load(user('a'))
  await settle()
  const others = [service.load(user('a')), service.load(user('a', ['attendance']))]
  await settle()
  // The first one may have read the data before the change that made the phone ask again.
  expect(started).toEqual(['a', 'a', 'a'])
  await answer()
  expect((await Promise.all([first, ...others])).map((data) => data.permissions)).toEqual([undefined, undefined, ['attendance']])
})
