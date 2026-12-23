import { describe, expect, it } from 'vitest'
import type { AuthUser } from '@rassemble/shared'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import type { OrganizationService } from '../organization/organization.controller'
import type { PrismaService } from '../prisma/prisma.service'

const person = (id: string, notes: string) => ({
  id,
  firstName: 'Prénom',
  lastName: id,
  gender: 'F',
  email: `${id}@exemple.fr`,
  phone: '',
  address: '',
  city: '',
  birthdate: null,
  status: 'membre',
  tags: [],
  joinedAt: new Date('2020-01-01T00:00:00Z'),
  notes,
})

/** Every table is empty except people. */
const prisma = new Proxy(
  {},
  {
    get: (_, table) => table === '$queryRaw' ? async () => [] : ({
      findMany: async () => (table === 'person' ? [person('p1', 'note de p1'), person('p2', 'note de p2')] : []),
      groupBy: async () => [],
      aggregate: async () => ({}),
    }),
  },
) as unknown as PrismaService
const organization = { get: async () => ({}) } as unknown as OrganizationService

const load = (role: 'admin' | 'member') => new BootstrapService(prisma, organization).load({ id: 'u1', personId: 'p1', role } as unknown as AuthUser)

describe('GET /bootstrap : notes de suivi', () => {
  it('ne les envoie jamais à un membre, même les siennes', async () => {
    const data = await load('member')
    expect(data.people.find((p) => p.id === 'p1')).toMatchObject({ email: 'p1@exemple.fr' })
    expect(JSON.stringify(data)).not.toContain('note de')
  })

  it('les envoie à un admin', async () => {
    expect((await load('admin')).people).toMatchObject([{ notes: 'note de p1' }, { notes: 'note de p2' }])
  })
})
