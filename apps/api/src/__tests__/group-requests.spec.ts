import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common'
import type { AuthUser, GroupAccess } from '@rassemble/shared'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { beforeEach, describe, expect, it } from 'vitest'
import { ROLES } from '../auth/decorators'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import { Prisma } from '../generated/prisma/client'
import { GroupsController, GroupsService, JoinRequestDto, MessageDto, ReviewRequestDto } from '../groups/groups.controller'
import { CreateMeetingDto, GroupMeetingsService } from '../groups/meetings.controller'
import { canManageGroup, canSeeGroup, joinRequestsWhere } from '../groups/rules'
import type { OrganizationService } from '../organization/organization.controller'
import type { PrismaService } from '../prisma/prisma.service'

const user = (personId: string, role: AuthUser['role'] = 'member'): AuthUser => ({ id: `u-${personId}`, email: `${personId}@exemple.fr`, role, personId })
const admin = user('admin', 'admin')
const leader = user('resp')
const sophie = user('sophie') // member of every group
const paul = user('paul') // member of none
const lea = user('lea') // member of none

type GroupRow = { id: string; name: string; access: GroupAccess; leaderId: string | null }
type RequestRow = { id: string; groupId: string; personId: string; message: string; status: 'pending' | 'rejected'; createdAt: Date; reviewedAt: Date | null }

const matches = (row: Record<string, any>, where: Record<string, any> = {}): boolean =>
  Object.entries(where).every(([k, v]) => {
    if (k === 'OR') return v.some((w: object) => matches(row, w))
    if (k === 'group') return matches(row.group, v)
    if (k === 'members') return row.memberIds.includes(v.some.personId)
    return v && typeof v === 'object' && 'in' in v ? v.in.includes(row[k]) : row[k] === v
  })

/** Groups "libre", "demande" and "secret", all led by "resp"; the tables this feature writes, in memory. */
class FakeDb {
  groups: GroupRow[] = (['open', 'request', 'confidential'] as const).map((access, i) => ({ id: ['libre', 'demande', 'secret'][i], name: `Nom-${access}`, access, leaderId: 'resp' }))
  members = this.groups.flatMap((g) => ['resp', 'sophie'].map((personId) => ({ groupId: g.id, personId })))
  requests: RequestRow[] = []

  private full = (g: GroupRow) => ({ ...g, members: this.members.filter((m) => m.groupId === g.id), memberIds: this.members.filter((m) => m.groupId === g.id).map((m) => m.personId) })
  private related = (groupId: string) => this.full(this.groups.find((g) => g.id === groupId)!)

  $queryRaw = async (query: TemplateStringsArray, personId: string) => {
    if (!query.join('').includes('JOIN LATERAL')) return []
    return this.groupMessage.findMany({ where: { group: { members: { some: { personId } } } } })
  }
  $transaction = <T>(fn: (tx: this) => Promise<T>) => fn(this)
  group = {
    findUnique: async ({ where }: any) => this.groups.filter((g) => g.id === where.id).map(this.full)[0] ?? null,
    findMany: async () => this.groups.map(this.full),
    update: async ({ where, data }: any) => void (this.groups = this.groups.map((g) => (g.id === where.id ? { ...g, ...data } : g))),
    delete: async ({ where }: any) => void (this.groups = this.groups.filter((g) => g.id !== where.id)),
  }
  groupMember = {
    createMany: async ({ data }: any) => {
      const added = data.filter((m: any) => !this.members.some((x) => matches(x, m)))
      this.members.push(...added)
      return { count: added.length }
    },
    deleteMany: async ({ where }: any) => {
      const before = this.members.length
      this.members = this.members.filter((m) => !matches(m, where))
      return { count: before - this.members.length }
    },
  }
  groupMessage = {
    groupBy: async () => [],
    findMany: async ({ where }: any) => this.groups.map((g) => ({ id: `msg-${g.id}`, groupId: g.id, personId: 'resp', text: `Texte-${g.access}`, sentAt: new Date(), group: this.related(g.id) })).filter((m) => matches(m, where)),
    create: async ({ data }: any) => ({ ...data, id: 'm', sentAt: new Date() }),
  }
  groupMeeting = {
    findMany: async ({ where }: any) =>
      this.groups
        .map((g) => ({ id: `r-${g.id}`, groupId: g.id, start: new Date(), end: new Date(), location: `Lieu-${g.access}`, note: '', cancelled: false, responses: [], group: this.related(g.id) }))
        .filter((m) => matches(m, where)),
  }
  groupMeetingResponse = { deleteMany: async () => undefined }
  groupJoinRequest = {
    create: async ({ data }: any) => {
      // The unique index on (groupId, personId).
      if (this.requests.some((r) => r.groupId === data.groupId && r.personId === data.personId)) throw new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 'test' })
      const row: RequestRow = { status: 'pending', createdAt: new Date(), reviewedAt: null, ...data, id: data.id ?? `d${this.requests.length + 1}` }
      this.requests.push(row)
      return row
    },
    findFirst: async ({ where }: any) => this.requests.find((r) => matches(r, where)) ?? null,
    findMany: async ({ where }: any) => this.requests.filter((r) => matches({ ...r, group: this.related(r.groupId) }, where)),
    deleteMany: async ({ where }: any) => {
      const before = this.requests.length
      this.requests = this.requests.filter((r) => !matches(r, where))
      return { count: before - this.requests.length }
    },
    updateMany: async ({ where, data }: any) => {
      const hit = this.requests.filter((r) => matches(r, where))
      this.requests = this.requests.map((r) => (hit.includes(r) ? { ...r, ...data } : r))
      return { count: hit.length }
    },
  }
}

let fake: FakeDb
let service: GroupsService
let meetings: GroupMeetingsService
const memberIds = (groupId: string) => fake.members.filter((m) => m.groupId === groupId).map((m) => m.personId)
const load = (u: AuthUser) => {
  const none = { findMany: async () => [], groupBy: async () => [] }
  const prisma = new Proxy(fake, { get: (t, k) => Reflect.get(t, k) ?? none }) as unknown as PrismaService
  return new BootstrapService(prisma, { get: async () => ({}) } as unknown as OrganizationService).load(u)
}

beforeEach(() => {
  fake = new FakeDb()
  service = new GroupsService(fake as unknown as PrismaService)
  meetings = new GroupMeetingsService(fake as unknown as PrismaService)
})

describe('règles', () => {
  const group = { access: 'confidential' as const, leaderId: 'resp', memberIds: ['sophie'] }

  it('un groupe confidentiel n’est vu que de ses membres, du responsable et des admins', () => {
    expect([admin, leader, sophie, paul].map((u) => canSeeGroup(u, group))).toEqual([true, true, true, false])
    for (const access of ['open', 'request'] as const) expect(canSeeGroup(paul, { ...group, access })).toBe(true)
  })

  it('le responsable et les admins gèrent', () => {
    expect([admin, leader, sophie, paul].map((u) => canManageGroup(u, group))).toEqual([true, true, false, false])
    expect(canManageGroup(paul, { leaderId: undefined })).toBe(false)
  })

  it('chacun charge ses demandes et celles qu’il peut traiter', () => {
    expect(joinRequestsWhere(paul)).toEqual({ OR: [{ personId: 'paul' }, { status: 'pending', group: { leaderId: 'paul' } }] })
    expect(joinRequestsWhere(admin)).toEqual({ OR: [{ personId: 'admin' }, { status: 'pending' }] })
  })
})

describe('requêtes', () => {
  const errors = async (cls: new () => object, body: object) => (await validate(plainToInstance(cls, body), { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property)

  it('message facultatif et limité, jamais au nom d’un autre', async () => {
    expect(await errors(JoinRequestDto, {})).toEqual([])
    expect(await errors(JoinRequestDto, { message: 'x'.repeat(500) })).toEqual([])
    expect(await errors(JoinRequestDto, { message: 'x'.repeat(501) })).toEqual(['message'])
    expect(await errors(JoinRequestDto, { personId: 'paul' })).toEqual(['personId'])
    expect(plainToInstance(JoinRequestDto, { message: '  bonjour ' }).message).toBe('bonjour')
  })

  it('on accepte ou on refuse, rien d’autre', async () => {
    for (const status of ['accepted', 'rejected']) expect(await errors(ReviewRequestDto, { status })).toEqual([])
    expect(await errors(ReviewRequestDto, { status: 'pending' })).toEqual(['status'])
  })

  it('créer, modifier et supprimer un groupe restent réservés aux admins', () => {
    const roles = (m: 'create' | 'update' | 'remove') => Reflect.getMetadata(ROLES, GroupsController.prototype[m])
    expect([roles('create'), roles('update'), roles('remove')]).toEqual([['admin'], ['admin'], ['admin']])
  })
})

describe('entrée libre ou sur demande', () => {
  it('on rejoint un groupe libre ; un groupe sur demande refuse, même un admin', async () => {
    expect((await service.join(paul, 'libre')).memberIds).toContain('paul')
    for (const u of [paul, admin]) await expect(service.join(u, 'demande')).rejects.toThrow(ForbiddenException)
    expect(memberIds('demande')).toEqual(['resp', 'sophie'])
  })

  it('une demande n’est possible que sur un groupe sur demande, pour qui n’en est pas membre', async () => {
    await expect(service.requestJoin(paul, 'libre', {})).rejects.toThrow(ConflictException)
    await expect(service.requestJoin(sophie, 'demande', {})).rejects.toThrow(ConflictException)
    expect(await service.requestJoin(paul, 'demande', { message: 'Bonjour' })).toMatchObject({ groupId: 'demande', personId: 'paul', message: 'Bonjour', status: 'pending' })
  })

  it('une seule demande en attente par personne et par groupe', async () => {
    await service.requestJoin(paul, 'demande', {})
    await expect(service.requestJoin(paul, 'demande', {})).rejects.toThrow('Vous avez déjà une demande en attente pour ce groupe.')
    await service.requestJoin(lea, 'demande', {})
    expect(fake.requests.map((r) => r.personId)).toEqual(['paul', 'lea'])
  })

  it('l’auteur retire sa demande ; pour tout autre elle n’existe pas', async () => {
    const { id } = await service.requestJoin(paul, 'demande', {})
    for (const u of [lea, sophie, leader, admin]) await expect(service.withdrawRequest(u, 'demande', id)).rejects.toThrow(NotFoundException)
    await expect(service.withdrawRequest(paul, 'libre', id)).rejects.toThrow(NotFoundException)
    await service.withdrawRequest(paul, 'demande', id)
    expect(fake.requests).toEqual([])
  })
})

describe('réponse à une demande', () => {
  it.each([leader, admin])('$personId accepte : la personne est membre et la demande disparaît', async (u) => {
    const { id } = await service.requestJoin(paul, 'demande', {})
    expect((await service.reviewRequest(u, 'demande', id, 'accepted')).memberIds).toEqual(['resp', 'sophie', 'paul'])
    expect(fake.requests).toEqual([])
    await expect(service.reviewRequest(u, 'demande', id, 'accepted')).rejects.toThrow(ConflictException)
    await expect(service.reviewRequest(u, 'demande', id, 'rejected')).rejects.toThrow(ConflictException)
    expect(memberIds('demande')).toEqual(['resp', 'sophie', 'paul'])
  })

  it('un membre, l’auteur ou le responsable d’un autre groupe ne peuvent pas répondre', async () => {
    const { id } = await service.requestJoin(paul, 'demande', {})
    fake.groups.push({ id: 'autre', name: 'Autre', access: 'open', leaderId: 'lea' })
    for (const u of [sophie, paul, lea]) await expect(service.reviewRequest(u, 'demande', id, 'accepted')).rejects.toThrow(ForbiddenException)
    // Through their own group, the request is not found.
    await expect(service.reviewRequest(lea, 'autre', id, 'accepted')).rejects.toThrow(ConflictException)
    expect(memberIds('demande')).toEqual(['resp', 'sophie'])
  })

  it('après un refus, l’auteur le voit et peut redemander', async () => {
    const { id } = await service.requestJoin(paul, 'demande', { message: 'un' })
    await service.reviewRequest(leader, 'demande', id, 'rejected')
    expect((await load(paul)).groupRequests).toMatchObject([{ status: 'rejected' }])
    expect((await load(leader)).groupRequests).toEqual([])
    await service.requestJoin(paul, 'demande', { message: 'deux' })
    expect(fake.requests).toMatchObject([{ message: 'deux', status: 'pending', reviewedAt: null }])
  })

  it('devenir membre autrement efface la demande', async () => {
    for (const add of [() => service.addMembers(admin, 'demande', ['paul']), () => service.update(admin, 'demande', { leaderId: 'paul' })]) {
      fake.members = fake.members.filter((m) => m.personId !== 'paul')
      await service.requestJoin(paul, 'demande', {})
      await add()
      expect(memberIds('demande')).toContain('paul')
      expect(fake.requests).toEqual([])
    }
  })
})

describe('ajout et départ', () => {
  it('le responsable n’ajoute que dans un groupe confidentiel ; un admin partout', async () => {
    expect((await service.addMembers(leader, 'secret', ['paul'])).memberIds).toContain('paul')
    await expect(service.addMembers(leader, 'libre', ['paul'])).rejects.toThrow(ForbiddenException)
    await expect(service.addMembers(sophie, 'secret', ['lea'])).rejects.toThrow(ForbiddenException)
    for (const id of ['libre', 'demande', 'secret']) expect((await service.addMembers(admin, id, ['lea'])).memberIds).toContain('lea')
  })

  it('personne n’entre seul dans un groupe confidentiel, même un admin', async () => {
    await expect(service.join(admin, 'secret')).rejects.toThrow(ForbiddenException)
    await expect(service.requestJoin(admin, 'secret', {})).rejects.toThrow(ConflictException)
  })

  it('un membre part seul, sans rien recevoir du groupe ; il ne retire personne', async () => {
    await expect(service.removeMember(sophie, 'secret', 'resp')).rejects.toThrow(ForbiddenException)
    expect(await service.removeMember(sophie, 'secret', 'sophie')).toBeUndefined()
    expect(JSON.stringify(await load(sophie))).not.toMatch(/confidential|secret/)
  })

  it('le responsable qui part laisse le groupe sans responsable', async () => {
    await service.removeMember(leader, 'demande', 'resp')
    expect(fake.groups.find((g) => g.id === 'demande')?.leaderId).toBeNull()
    await expect(service.addMembers(leader, 'secret', ['paul'])).resolves.toBeDefined()
  })
})

describe('groupe confidentiel : invisible', () => {
  const meeting = plainToInstance(CreateMeetingDto, { date: '2099-01-06', startTime: '19:00', endTime: '21:00' })
  const routes: [string, (u: AuthUser, id: string) => Promise<unknown>][] = [
    ['rejoindre', (u, id) => service.join(u, id)],
    ['demander', (u, id) => service.requestJoin(u, id, {})],
    ['retirer une demande', (u, id) => service.withdrawRequest(u, id, 'd1')],
    ['répondre à une demande', (u, id) => service.reviewRequest(u, id, 'd1', 'accepted')],
    ['ajouter', (u, id) => service.addMembers(u, id, [u.personId])],
    ['partir', (u, id) => service.removeMember(u, id, u.personId)],
    ['retirer quelqu’un', (u, id) => service.removeMember(u, id, 'resp')],
    ['lire les messages', (u, id) => service.messages(u, id)],
    ['écrire', (u, id) => service.send(u, id, { text: 'x' })],
    ['créer une rencontre', (u, id) => meetings.create(u, id, meeting)],
    ['modifier une rencontre', (u, id) => meetings.update(u, id, 'r-secret', {})],
    ['supprimer une rencontre', (u, id) => meetings.remove(u, id, 'r-secret')],
    ['répondre à une rencontre', (u, id) => meetings.respond(u, id, 'r-secret', 'yes')],
  ]

  it.each(routes)('%s : même 404 que pour un identifiant inconnu', async (_, call) => {
    const answer = (id: string) => call(paul, id).then(() => 'accepté', (e) => [e.constructor, e.message])
    const unknown = await answer('inconnu')
    expect(unknown[0]).toBe(NotFoundException)
    expect(await answer('secret')).toEqual(unknown)
  })

  it('absent du /bootstrap d’un non-membre ; présent pour ses membres et les admins', async () => {
    const seen = JSON.stringify(await load(paul))
    expect(seen).not.toMatch(/secret|confidential/)
    expect(seen).toContain('Nom-request')
    for (const u of [sophie, leader, admin]) expect(JSON.stringify(await load(u))).toContain('Nom-confidential')
  })

  it('un groupe qui devient confidentiel oublie ses demandes', async () => {
    await service.requestJoin(paul, 'demande', { message: 'Bonjour' })
    await service.update(admin, 'demande', { access: 'confidential' })
    expect(fake.requests).toEqual([])
    expect((await load(paul)).groups.map((g) => g.id)).toEqual(['libre'])
  })

  it('n’envoie jamais une demande sans son groupe, même s’il en restait une en base', async () => {
    await fake.groupJoinRequest.create({ data: { groupId: 'secret', personId: 'paul', message: '' } })
    expect((await load(paul)).groupRequests).toEqual([])
  })
})

describe('GET /bootstrap : demandes', () => {
  it('l’auteur, le responsable et les admins la reçoivent, personne d’autre', async () => {
    await service.requestJoin(paul, 'demande', { message: 'MESSAGE-PRIVÉ' })
    for (const u of [paul, leader, admin]) expect((await load(u)).groupRequests).toMatchObject([{ personId: 'paul', message: 'MESSAGE-PRIVÉ' }])
    for (const u of [sophie, lea]) expect(JSON.stringify(await load(u))).not.toContain('MESSAGE-PRIVÉ')
  })

  it('un non-membre d’un groupe ordinaire reçoit sa fiche et ses membres, ni messages ni rencontres', async () => {
    const data = await load(paul)
    expect(data.groups.find((g) => g.id === 'libre')).toMatchObject({ name: 'Nom-open', memberIds: ['resp', 'sophie'] })
    expect([data.groupMessages, data.groupMeetings]).toEqual([[], []])
  })
})

describe('GET /groups/:id/messages : discussion du portail', () => {
  it('un membre reçoit uniquement les messages du groupe demandé', async () => {
    expect(await service.messages(sophie, 'secret')).toMatchObject({ groupMessages: [{ id: 'msg-secret', groupId: 'secret' }] })
    expect(await service.messages(admin, 'secret')).toEqual({ groupMessages: [], groupMeetings: [] })
    fake.members.push({ groupId: 'secret', personId: admin.personId })
    expect(await service.messages(admin, 'secret')).toMatchObject({ groupMessages: [{ id: 'msg-secret' }] })
  })

  it('relit l’appartenance pendant la requête des messages', async () => {
    const findUnique = fake.group.findUnique
    fake.group.findUnique = async (args) => {
      const row = await findUnique(args)
      fake.members = fake.members.filter((m) => m.personId !== sophie.personId)
      return row
    }
    expect(await service.messages(sophie, 'libre')).toEqual({ groupMessages: [], groupMeetings: [] })
    expect(await service.messages(paul, 'libre')).toEqual({ groupMessages: [], groupMeetings: [] })
  })
})

describe('MessageDto', () => {
  it('retire les espaces autour, et refuse un message sans rien d’autre', async () => {
    const read = (text: string) => plainToInstance(MessageDto, { text })
    expect(read(' Bonjour ').text).toBe('Bonjour')
    expect(await validate(read(' Bonjour '))).toEqual([])
    expect((await validate(read(' \n '))).map((e) => e.property)).toEqual(['text'])
  })
})
