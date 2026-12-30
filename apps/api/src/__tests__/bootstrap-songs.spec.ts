import { describe, expect, it } from 'vitest'
import type { AuthUser } from '@rassemble/shared'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import type { OrganizationService } from '../organization/organization.controller'
import type { PrismaService } from '../prisma/prisma.service'

const song = {
  id: 's1',
  title: 'Chant inventé',
  author: '',
  ccli: '',
  sections: [{ type: 'couplet', text: 'PAROLES' }],
  links: [{ label: 'Partition', url: 'https://exemple.fr/p' }, 'illisible'],
  createdAt: new Date('2026-01-01T00:00:00Z'),
  arrangements: [{ id: 'a1', songId: 's1', name: 'Standard', key: 'Sol', tempo: null, link: '', chart: 'GRILLE', position: 0 }],
}

/** Every table is empty except songs; keeps the filter the songs were asked with. */
async function load(role: 'admin' | 'member') {
  let where: unknown
  const prisma = new Proxy(
    {},
    {
      get: (_, table) => table === '$queryRaw' ? async () => [] : ({
        findMany: async (args?: { where?: unknown }) => {
          if (table !== 'song') return []
          where = args?.where
          return [song]
        },
        groupBy: async () => [],
      }),
    },
  ) as unknown as PrismaService
  const organization = { get: async () => ({}) } as unknown as OrganizationService
  const data = await new BootstrapService(prisma, organization).load({ id: 'u1', personId: 'p1', role } as unknown as AuthUser)
  return { where, songs: data.songs }
}

describe('GET /bootstrap : chants', () => {
  it('un membre ne reçoit que les chants des plans reçus où il est affecté, sans les paroles séparées', async () => {
    const { where, songs } = await load('member')
    expect(where).toMatchObject({ planItems: { some: { plan: { OR: [{ date: {} }, { id: { in: [] } }], assignments: { some: { personId: 'p1' } } } } } })
    expect(songs).toMatchObject([{ id: 's1', key: 'Sol', sections: [], links: [{ label: 'Partition', url: 'https://exemple.fr/p' }], arrangements: [{ chart: 'GRILLE' }] }])
    expect(JSON.stringify(songs)).not.toContain('PAROLES')
    expect(songs[0]).not.toHaveProperty('hasLyrics')
  })

  it('un admin reçoit toute la bibliothèque : si chaque chant a des paroles, jamais lesquelles', async () => {
    const { where, songs } = await load('admin')
    expect(where).toEqual({})
    expect(songs).toMatchObject([{ hasLyrics: true, sections: [] }])
    expect(JSON.stringify(songs)).not.toContain('PAROLES')
  })
})
