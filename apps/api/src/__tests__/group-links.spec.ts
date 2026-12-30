import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common'
import type { AuthUser, GroupAccess } from '@rassemble/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import { createValidationPipe } from '../common/validation.pipe'
import { CreateGroupLinkDto, GroupLinksService, MAX_GROUP_LINKS, UpdateGroupLinkDto } from '../groups/links.controller'
import type { OrganizationService } from '../organization/organization.controller'
import { PublicLinkDto } from '../organization/public-page.controller'
import type { PrismaService } from '../prisma/prisma.service'

const user = (personId: string, role: AuthUser['role'] = 'member'): AuthUser => ({ id: `u-${personId}`, email: `${personId}@exemple.fr`, role, personId })
const admin = user('admin', 'admin')
const leader = user('resp')
const sophie = user('sophie') // member of both groups
const paul = user('paul') // member of none
const NEW = { title: 'Nouveau', url: 'https://exemple.fr/nouveau' }

type LinkRow = { id: string; groupId: string; title: string; url: string; note: string; createdAt: Date }

/** Groups "libre" and "secret", both led by "resp", with one link each; `FOR UPDATE` really makes transactions wait. */
class FakeDb {
  groups = (['open', 'confidential'] as GroupAccess[]).map((access, i) => ({ id: ['libre', 'secret'][i], name: `Nom-${access}`, access, leaderId: 'resp', members: [{ personId: 'resp' }, { personId: 'sophie' }] }))
  links: LinkRow[] = this.groups.map((g) => ({ id: `lien-${g.id}`, groupId: g.id, title: `Titre-${g.id}`, url: `https://exemple.fr/${g.id}`, note: '', createdAt: new Date() }))
  private queue = Promise.resolve()
  $queryRaw = async () => []

  $transaction = async <T>(fn: (tx: object) => Promise<T>) => {
    let release = () => {}
    const lock = async () => {
      const previous = this.queue
      this.queue = new Promise((resolve) => (release = resolve))
      await previous
    }
    try {
      return await fn({ ...this, $queryRaw: lock })
    } finally {
      release()
    }
  }
  private at = (where: { id?: string; groupId: string }) => this.links.filter((l) => l.groupId === where.groupId && (!where.id || l.id === where.id))
  group = {
    findUnique: async ({ where }: any) => this.groups.find((g) => g.id === where.id) ?? null,
    findMany: async () => this.groups,
  }
  groupLink = {
    count: async ({ where }: any) => this.at(where).length,
    create: async ({ data }: any) => {
      const row: LinkRow = { note: '', createdAt: new Date(), ...data, id: `n${this.links.length}` }
      this.links.push(row)
      return row
    },
    findFirst: async ({ where }: any) => this.at(where)[0] ?? null,
    update: async ({ where, data }: any) => Object.assign(this.links.find((l) => l.id === where.id)!, data),
    deleteMany: async ({ where }: any) => {
      const gone = this.at(where)
      this.links = this.links.filter((l) => !gone.includes(l))
      return { count: gone.length }
    },
    findMany: async ({ where }: any) => {
      const personId = where.group?.members.some.personId
      return this.links.filter((l) => !personId || this.groups.find((g) => g.id === l.groupId)!.members.some((m) => m.personId === personId))
    },
  }
}

let fake: FakeDb
let service: GroupLinksService
const load = (u: AuthUser) => {
  const none = { findMany: async () => [], groupBy: async () => [] }
  const prisma = new Proxy(fake, { get: (t, k) => Reflect.get(t, k) ?? none }) as unknown as PrismaService
  return new BootstrapService(prisma, { get: async () => ({}) } as unknown as OrganizationService).load(u)
}

beforeEach(() => {
  fake = new FakeDb()
  service = new GroupLinksService(fake as unknown as PrismaService)
})

const writes: [string, (u: AuthUser, groupId: string) => Promise<unknown>][] = [
  ['ajouter', (u, id) => service.create(u, id, NEW)],
  ['corriger', (u, id) => service.update(u, id, `lien-${id}`, { title: 'Corrigé' })],
  ['supprimer', (u, id) => service.remove(u, id, `lien-${id}`)],
]

describe('écriture', () => {
  it.each([leader, admin])('$personId ajoute, corrige et supprime', async (u) => {
    const created = await service.create(u, 'libre', { ...NEW, note: 'Utile' })
    expect(created).toEqual({ id: created.id, groupId: 'libre', ...NEW, note: 'Utile' })
    expect(await service.update(u, 'libre', created.id, { note: '' })).toEqual({ ...created, note: '' })
    await service.remove(u, 'libre', created.id)
    expect(fake.links.map((l) => l.id)).toEqual(['lien-libre', 'lien-secret'])
  })

  it.each(writes)('%s : refusé à un membre et à un non-membre, sans rien changer', async (_, write) => {
    const before = structuredClone(fake.links)
    for (const u of [sophie, paul]) await expect(write(u, 'libre')).rejects.toThrow(ForbiddenException)
    await expect(write(sophie, 'secret')).rejects.toThrow(ForbiddenException)
    expect(fake.links).toEqual(before)
  })

  it.each(writes)('%s : un groupe confidentiel répond le même 404 qu’un groupe inconnu', async (_, write) => {
    const answer = (id: string) => write(paul, id).then(() => 'accepté', (e) => [e.constructor, e.message])
    const unknown = await answer('inconnu')
    expect(unknown).toEqual([NotFoundException, 'Groupe introuvable'])
    expect(await answer('secret')).toEqual(unknown)
  })

  it('un lien ne se modifie pas par l’adresse d’un autre groupe', async () => {
    await expect(service.update(admin, 'libre', 'lien-secret', { title: 'x' })).rejects.toThrow('Lien introuvable')
    await expect(service.remove(admin, 'libre', 'lien-secret')).rejects.toThrow(NotFoundException)
    expect(fake.links[1].title).toBe('Titre-secret')
  })
})

describe('nombre maximum', () => {
  it('refuse un lien de trop, groupe par groupe', async () => {
    for (let i = 1; i < MAX_GROUP_LINKS; i++) await service.create(leader, 'libre', NEW)
    await expect(service.create(admin, 'libre', NEW)).rejects.toThrow(new ConflictException('20 liens au plus par groupe.'))
    await expect(service.create(leader, 'secret', NEW)).resolves.toBeDefined()
    await service.remove(leader, 'libre', 'lien-libre')
    await expect(service.create(leader, 'libre', NEW)).resolves.toBeDefined()
  })

  it('tient aussi quand des ajouts arrivent en même temps', async () => {
    const results = await Promise.allSettled(Array.from({ length: MAX_GROUP_LINKS + 5 }, () => service.create(leader, 'libre', NEW)))
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(MAX_GROUP_LINKS - 1)
    expect(fake.links.filter((l) => l.groupId === 'libre')).toHaveLength(MAX_GROUP_LINKS)
  })
})

describe('GET /bootstrap', () => {
  it('les membres et les admins reçoivent les liens, un non-membre rien, même d’un groupe libre', async () => {
    for (const u of [sophie, leader, admin]) expect((await load(u)).groupLinks.map((l) => l.id)).toEqual(['lien-libre', 'lien-secret'])
    const seen = await load(paul)
    expect(seen.groups.map((g) => g.id)).toEqual(['libre'])
    expect(seen.groupLinks).toEqual([])
    expect(JSON.stringify(seen)).not.toMatch(/Titre-|lien-/)
  })
})

describe('contenu d’un lien', () => {
  const pipe = createValidationPipe()
  const messages = (metatype: new () => object, body: object): Promise<string[]> =>
    pipe.transform(body, { type: 'body', metatype }).then(
      () => [],
      (e) => e.getResponse().message,
    )

  it('accepte http et https, et retire les espaces autour', async () => {
    for (const url of ['http://exemple.fr', 'https://exemple.fr/a?b=1#c', 'HTTPS://exemple.fr', 'https://exemple.fr/@equipe', 'https://exemple.fr:8443/x'])
      expect(await messages(CreateGroupLinkDto, { title: 'x', url }), url).toEqual([])
    expect(await pipe.transform({ title: ' Repas ', url: ' https://exemple.fr ', note: ' a ' }, { type: 'body', metatype: CreateGroupLinkDto })).toEqual({ title: 'Repas', url: 'https://exemple.fr', note: 'a' })
  })

  it('refuse les autres protocoles, les identifiants et ce qui n’est pas une adresse', async () => {
    const refused = [
      'javascript:alert(1)',
      'JavaScript:alert(1)//https://exemple.fr',
      'java\nscript:alert(1)',
      'data:text/html,x',
      'ftp://exemple.fr',
      'file:///etc/hosts',
      '//exemple.fr',
      'exemple.fr',
      'https://',
      'https://localhost',
      'https://exemple.fr@autre.fr',
      'https://nom:mdp@exemple.fr',
      'https://exemple.fr\\@autre.fr',
      'https://exemple .fr',
    ]
    for (const dto of [CreateGroupLinkDto, UpdateGroupLinkDto])
      for (const url of refused) expect(await messages(dto, { title: 'x', url }), url).toEqual(['Le lien doit être une adresse http:// ou https://.'])
  })

  it('suit la règle de la page publique, qui n’accepte que https', async () => {
    expect(await messages(PublicLinkDto, { label: 'x', url: 'http://exemple.fr' })).toEqual(['Le lien doit être une adresse https://.'])
    expect(await messages(PublicLinkDto, { label: 'x', url: 'https://exemple.fr' })).toEqual([])
  })

  it('titre obligatoire, textes limités, aucun autre champ', async () => {
    const { url } = NEW
    expect(await messages(CreateGroupLinkDto, { title: '  ', url })).toEqual(['Donnez un titre au lien.'])
    expect(await messages(UpdateGroupLinkDto, { title: '' })).toEqual(['Donnez un titre au lien.'])
    expect(await messages(CreateGroupLinkDto, { title: 'x'.repeat(101), url })).toEqual(['Titre : 100 caractères au maximum.'])
    expect(await messages(CreateGroupLinkDto, { title: 'x', url: `${url}/${'x'.repeat(500)}` })).toEqual(['Adresse web : 500 caractères au maximum.'])
    expect(await messages(CreateGroupLinkDto, { title: 'x', url, note: 'x'.repeat(301) })).toEqual(['Note : 300 caractères au maximum.'])
    expect(await messages(UpdateGroupLinkDto, { groupId: 'secret' })).toEqual(['Champ non reconnu : « groupId ».'])
    expect(await messages(UpdateGroupLinkDto, { note: null })).toHaveLength(1)
  })
})
