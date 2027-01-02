import 'reflect-metadata'
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, type ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { CustomCriterion, CustomField, CustomValue, ListCriteria, Person } from '@rassemble/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { RolesGuard } from '../auth/guards'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import { createValidationPipe } from '../common/validation.pipe'
import type * as db from '../generated/prisma/client'
import type { OrganizationService } from '../organization/organization.controller'
import { ageOn } from '../common/days'
import { cleanCriteria, criteriaRefusal, listProblems, selectPeople, type ListContext } from '../people/lists'
import { CreatePersonListDto, PersonListsController, PersonListsService } from '../people/lists.controller'
import { DEFAULT_CHOICES } from '../common/defaults'
import type { PrismaService } from '../prisma/prisma.service'
import { creationTable } from './creations'
import { ADMIN } from './users'

const { statuses } = DEFAULT_CHOICES
const person = (id: string, patch: Partial<Person> = {}): Person => ({
  id,
  firstName: id,
  lastName: 'Test',
  gender: 'F',
  email: `${id}@exemple.fr`,
  phone: '06 00 00 00 00',
  address: '1 rue Inventée',
  city: 'Lyon',
  status: 'membre',
  tags: [],
  joinedAt: '2020-06-15',
  ...patch,
})

const ctx = (patch: Partial<ListContext> = {}): ListContext => ({ today: '2026-12-21', group: null, team: null, statuses, housedIds: new Set(), fields: [], customValue: () => undefined, ...patch })
const ids = (people: Person[], criteria: ListCriteria, context = ctx()) => selectPeople(people, criteria, context).map((p) => p.id)

describe('règles : un critère à la fois', () => {
  it('statut', () => {
    expect(ids([person('a'), person('b', { status: 'visiteur' })], { status: 'visiteur' })).toEqual(['b'])
  })

  it('étiquettes : toutes, ou au moins une', () => {
    const people = [person('a', { tags: ['Louange', 'Accueil'] }), person('b', { tags: ['Accueil'] }), person('c'), person('d', { tags: undefined })]
    const values = ['Louange', 'Accueil']
    expect(ids(people, { tags: { values, match: 'all' } })).toEqual(['a'])
    expect(ids(people, { tags: { values, match: 'any' } })).toEqual(['a', 'b'])
  })

  it('ville : sans accents, casse ni ponctuation, mais en entier', () => {
    const people = [person('a', { city: 'Saint-Étienne' }), person('b', { city: ' saint etienne ' }), person('c', { city: 'Saint-Étienne-du-Bois' }), person('d', { city: '' })]
    expect(ids(people, { city: 'SAINT ETIENNE' })).toEqual(['a', 'b'])
  })

  it('groupe : ses inscrits', () => {
    expect(ids([person('a'), person('b')], { groupId: 'g' }, ctx({ group: { memberIds: new Set(['b']) } }))).toEqual(['b'])
  })

  it('équipe : même règle que les postes ouverts (étiquette ou responsable, jamais inactif)', () => {
    const people = [person('a', { tags: ['Son'] }), person('chef'), person('b', { tags: ['Son'], status: 'inactif' }), person('c')]
    expect(ids(people, { teamId: 't' }, ctx({ team: { tag: 'Son', leaderId: 'chef' } }))).toEqual(['a', 'chef'])
  })

  it('âge : bornes comprises, jamais une fiche sans date de naissance', () => {
    const people = [
      person('17', { birthdate: '2008-12-22' }),
      person('18', { birthdate: '2008-12-21' }),
      person('25', { birthdate: '2000-12-22' }),
      person('26', { birthdate: '2000-12-21' }),
      person('?'),
    ]
    expect(ids(people, { age: { min: 18, max: 25 } })).toEqual(['18', '25'])
    expect(ids(people, { age: { max: 17 } })).toEqual(['17'])
    expect(ids(people, { age: { min: 26 } })).toEqual(['26'])
    expect(ids(people, { age: { min: 0 } })).not.toContain('?')
  })

  it('âge d’une personne née un 29 février', () => {
    expect(ageOn('2026-02-28', '2008-02-29')).toBe(17)
    expect(ageOn('2026-03-01', '2008-02-29')).toBe(18)
    expect(ageOn('2028-02-29', '2008-02-29')).toBe(20)
  })

  it('date d’arrivée : bornes comprises, ouvertes d’un côté si besoin', () => {
    const people = [person('a', { joinedAt: '2025-12-31' }), person('b', { joinedAt: '2026-01-01' }), person('c', { joinedAt: '2026-06-30' }), person('d', { joinedAt: '2026-07-01' })]
    expect(ids(people, { joined: { from: '2026-01-01', to: '2026-06-30' } })).toEqual(['b', 'c'])
    expect(ids(people, { joined: { from: '2026-06-30' } })).toEqual(['c', 'd'])
    expect(ids(people, { joined: { to: '2025-12-31' } })).toEqual(['a'])
  })

  it('coordonnées manquantes : toutes celles demandées, un champ d’espaces compte comme vide', () => {
    const people = [person('a', { email: '' }), person('b', { phone: '  ' }), person('c', { email: '', phone: '' }), person('d')]
    expect(ids(people, { missing: ['email'] })).toEqual(['a', 'c'])
    expect(ids(people, { missing: ['phone'] })).toEqual(['b', 'c'])
    expect(ids(people, { missing: ['email', 'phone'] })).toEqual(['c'])
  })

  it('foyer : en a un, ou pas', () => {
    const context = ctx({ housedIds: new Set(['a']) })
    expect(ids([person('a'), person('b')], { household: true }, context)).toEqual(['a'])
    expect(ids([person('a'), person('b')], { household: false }, context)).toEqual(['b'])
  })
})

describe('règles : champs personnalisés', () => {
  const field = (id: string, type: CustomField['type'], options: CustomField['options'] = []): CustomField => ({ id, name: `Champ ${id}`, type, options })
  const fields = [field('text', 'text'), field('date', 'date'), field('flag', 'boolean'), field('choice', 'choice', [{ id: 'o1', name: 'A' }, { id: 'o2', name: 'B' }, { id: 'o3', name: 'C' }]), field('choices', 'choices', [{ id: 'o1', name: 'A' }, { id: 'o2', name: 'B' }, { id: 'o3', name: 'C' }])]
  /** Fiches a, b, c… hold these values, in order. */
  const found = (criterion: CustomCriterion, ...values: (CustomValue | undefined)[]) => {
    const names = [...'abcdef'].slice(0, values.length)
    return ids(names.map((n) => person(n)), { custom: [criterion] }, ctx({ fields, customValue: (id, fieldId) => (fieldId === criterion.fieldId ? values[names.indexOf(id)] : undefined) })).join('')
  }
  const problem = (criterion: CustomCriterion, known = fields) => listProblems({ custom: [criterion] }, { group: null, team: null, statuses, fields: known }).join(' ')

  it('texte : contient, sans accents ni casse ; un champ vide ne contient rien', () => {
    expect(found({ fieldId: 'text', contains: 'ELEC' }, 'Électricien', 'Plombier', undefined, 'électro')).toBe('ad')
    expect(found({ fieldId: 'text', contains: 'a+' }, 'A+', 'A-')).toBe('a')
  })

  it('date : bornes comprises, une seule possible ; une fiche sans date n’entre jamais', () => {
    const days = ['2026-01-01', '2026-06-15', '2026-12-31', undefined]
    expect(found({ fieldId: 'date', from: '2026-06-15' }, ...days)).toBe('bc')
    expect(found({ fieldId: 'date', to: '2026-06-15' }, ...days)).toBe('ab')
    expect(found({ fieldId: 'date', from: '2026-01-02', to: '2026-12-30' }, ...days)).toBe('b')
  })

  it('oui / non : « Non » n’est pas « non renseigné »', () => {
    expect(found({ fieldId: 'flag', flag: true }, true, false, undefined)).toBe('a')
    expect(found({ fieldId: 'flag', flag: false }, true, false, undefined)).toBe('b')
    expect(found({ fieldId: 'flag', empty: true }, true, false, undefined)).toBe('c')
  })

  it('choix : un parmi plusieurs, ou vide', () => {
    expect(found({ fieldId: 'choice', options: ['o1', 'o3'] }, 'o1', 'o2', 'o3', undefined)).toBe('ac')
    expect(found({ fieldId: 'choice', empty: true }, 'o1', undefined)).toBe('b')
  })

  it('plusieurs choix : contient au moins un de ceux demandés, ou vide', () => {
    expect(found({ fieldId: 'choices', options: ['o1', 'o3'] }, ['o1', 'o2'], ['o2'], ['o3'], undefined)).toBe('ac')
    expect(found({ fieldId: 'choices', empty: true }, ['o1'], undefined)).toBe('b')
    expect(problem({ fieldId: 'choices', options: ['o1', 'parti'] })).toContain('n’existe plus')
    expect(problem({ fieldId: 'choices', contains: 'A' })).toContain('ne convient pas')
  })

  it('plusieurs champs se combinent par « et »', () => {
    const custom = [{ fieldId: 'flag', flag: true }, { fieldId: 'text', empty: true as const }]
    const values: Record<string, CustomValue> = { 'a|flag': true, 'b|flag': true, 'b|text': 'x' }
    expect(ids([person('a'), person('b'), person('c')], { custom }, ctx({ fields, customValue: (id, f) => values[`${id}|${f}`] }))).toEqual(['a'])
  })

  it('champ ou choix supprimé : un message, même s’il reste un des choix demandés', () => {
    expect(problem({ fieldId: 'parti', empty: true })).toContain('n’existe plus')
    expect(problem({ fieldId: 'choice', options: ['o1', 'parti'] })).toContain('« Champ choice » : un des choix demandés n’existe plus')
    expect(problem({ fieldId: 'choice', options: ['o1', 'o2'] })).toBe('')
  })

  it('critère incomplet, mélangé ou d’un autre type : refusé, jamais ignoré', () => {
    for (const criterion of [{}, { contains: '' }, { contains: '\u0301' }, { options: [] }]) expect(problem({ fieldId: 'text', ...criterion }), JSON.stringify(criterion)).toContain('précisez')
    for (const criterion of [{ flag: true }, { from: '2026-01-01' }, { contains: 'x', empty: true as const }]) expect(problem({ fieldId: 'text', ...criterion }), JSON.stringify(criterion)).toContain('ne convient pas')
    expect(problem({ fieldId: 'date', from: '2026-02-01', to: '2026-01-01' })).toContain('après la dernière')
    // What the cleaning keeps, so that it is refused above.
    expect(cleanCriteria({ custom: [{ fieldId: 'text', contains: '' }, { fieldId: 'flag', flag: false }] })).toEqual({ custom: [{ fieldId: 'text', contains: '' }, { fieldId: 'flag', flag: false }] })
    expect(cleanCriteria({ custom: [] })).toEqual({})
  })
})

describe('règles : ensemble', () => {
  it('les critères se combinent par « et », dans l’ordre reçu', () => {
    const people = [person('c', { status: 'visiteur' }), person('a', { status: 'visiteur', city: 'Paris' }), person('b'), person('d', { status: 'visiteur', city: 'lyon' })]
    expect(ids(people, { status: 'visiteur', city: 'Lyon' })).toEqual(['c', 'd'])
    expect(ids(people, { status: 'visiteur', city: 'Lyon', household: true })).toEqual([])
  })

  it('un groupe, une équipe ou un critère inconnus sont signalés', () => {
    const none = { group: null, team: null, statuses, fields: [] }
    expect(listProblems({ status: 'retire' }, none)).toEqual([expect.stringContaining('Le statut choisi n’existe plus')])
    expect(listProblems({ status: 'membre' }, none)).toEqual([])
    expect(listProblems({ groupId: 'g' }, none)).toEqual([expect.stringContaining('Le groupe choisi n’existe plus')])
    expect(listProblems({ groupId: 'g', teamId: 't' }, none)).toHaveLength(2)
    expect(listProblems({ groupId: 'g' }, { ...none, group: { memberIds: new Set() } })).toEqual([])
    expect(listProblems({ status: 'membre', avenir: 1 } as ListCriteria, none)).toEqual([expect.stringContaining('critère inconnu')])
  })

  it('cleanCriteria retire ce qui est vide et garde 0 et « sans foyer »', () => {
    const empty = { status: null, tags: { values: [], match: 'all' }, city: '', groupId: '', age: {}, joined: { from: '' }, missing: [], household: null }
    expect(cleanCriteria(empty as unknown as ListCriteria)).toEqual({})
    expect(cleanCriteria({ age: { min: 0 }, household: false })).toEqual({ age: { min: 0 }, household: false })
  })

  it('criteriaRefusal : aucun critère, bornes inversées', () => {
    expect(criteriaRefusal({})).toBe('Choisissez au moins un critère.')
    expect(criteriaRefusal({ age: { min: 30, max: 18 } })).toContain('L’âge minimum')
    expect(criteriaRefusal({ joined: { from: '2026-02-01', to: '2026-01-01' } })).toContain('date d’arrivée')
    expect(criteriaRefusal({ age: { min: 18, max: 18 } })).toBeNull()
  })
})

/** Rows as Prisma returns them, in memory. */
class FakeDb {
  lists = new Map<string, db.PersonList>()
  people: db.Person[] = []
  groups = new Map<string, string[]>()

  creation = creationTable()
  $queryRaw = async () => []
  $transaction = <T>(read: (tx: this) => Promise<T>) => read(this)
  personList = {
    create: async ({ data }: { data: { id: string; name: string; criteria: object } }) => {
      const row = { ...data, criteria: data.criteria as db.Prisma.JsonObject, createdAt: new Date() }
      this.lists.set(row.id, row)
      return row
    },
    update: async ({ where, data }: { where: { id: string }; data: Partial<db.PersonList> }) => {
      const row = { ...this.lists.get(where.id)!, ...data }
      this.lists.set(where.id, row)
      return row
    },
    findUnique: async ({ where }: { where: { id: string } }) => this.lists.get(where.id) ?? null,
    deleteMany: async ({ where }: { where: { id: string } }) => ({ count: Number(this.lists.delete(where.id)) }),
  }
  person = { findMany: async () => this.people }
  householdMember = { findMany: async () => [] }
  household = { findMany: async () => [] }
  group = {
    findUnique: async ({ where }: { where: { id: string } }) => {
      const members = this.groups.get(where.id)
      return members ? { members: members.map((personId) => ({ personId })) } : null
    },
  }
  team = { findUnique: async () => null }
  fields = [{ id: 'c1', name: 'Métier', type: 'text', position: 0, options: [] }]
  membershipStatus = { findMany: async () => statuses }
  customField = { findMany: async () => this.fields }
  customValue = { findMany: async () => ['a', 'b'].map((personId) => ({ personId, fieldId: 'c1', text: `Métier de ${personId}`, date: null, flag: null, optionId: null })) }
  customValueChoice = { findMany: async () => [] }
}

const row = (id: string, patch: Partial<db.Person> = {}): db.Person => ({
  id,
  firstName: id,
  lastName: 'Test',
  gender: 'F',
  email: '',
  phone: '',
  address: '',
  city: 'Lyon',
  birthdate: null,
  status: 'membre',
  tags: [],
  joinedAt: new Date('2020-06-15T00:00:00Z'), keptSince: new Date('2026-01-01'),
  notes: null,
  ...patch,
})

describe('PersonListsService', () => {
  let fake: FakeDb
  let service: PersonListsService

  beforeEach(() => {
    fake = new FakeDb()
    fake.people = [row('a'), row('b', { status: 'visiteur' })]
    fake.groups.set('g', ['b'])
    service = new PersonListsService(fake as unknown as PrismaService)
  })

  it('n’enregistre que le nom et les critères, et recalcule à chaque ouverture', async () => {
    expect(await service.create(ADMIN, { id: 'l', name: 'Visiteurs', criteria: { status: 'visiteur' } })).toEqual({ id: 'l', name: 'Visiteurs', criteria: { status: 'visiteur' } })
    expect(Object.keys(fake.lists.get('l')!).sort()).toEqual(['createdAt', 'criteria', 'id', 'name'])
    expect(await service.people('l')).toEqual({ personIds: ['b'], problems: [] })
    fake.people.push(row('c', { status: 'visiteur' }))
    expect((await service.people('l')).personIds).toEqual(['b', 'c'])
  })

  it('groupe supprimé : un message, aucune fiche, et pas d’export', async () => {
    await service.create(ADMIN, { id: 'l', name: 'Groupe', criteria: { groupId: 'g', status: 'visiteur' } })
    expect((await service.people('l')).personIds).toEqual(['b'])
    fake.groups.delete('g')
    expect(await service.people('l')).toEqual({ personIds: [], problems: [expect.stringContaining('Le groupe choisi n’existe plus')] })
    await expect(service.exportCsv('l')).rejects.toThrow(ConflictException)
  })

  it('champ personnalisé : la liste suit les fiches ; champ supprimé, un message et aucune fiche', async () => {
    fake.people.push(row('c'))
    await service.create(ADMIN, { id: 'l', name: 'Métier vide', criteria: { custom: [{ fieldId: 'c1', empty: true }] } })
    expect(await service.people('l')).toEqual({ personIds: ['c'], problems: [] })
    await service.update('l', { name: 'Métier', criteria: { custom: [{ fieldId: 'c1', contains: 'METIER de b' }] } })
    expect((await service.people('l')).personIds).toEqual(['b'])
    fake.fields = []
    expect(await service.people('l')).toEqual({ personIds: [], problems: [expect.stringContaining('champ personnalisé choisi n’existe plus')] })
    await expect(service.exportCsv('l')).rejects.toThrow(ConflictException)
    await expect(service.update('l', { name: 'Métier', criteria: { custom: [{ fieldId: 'c1', empty: true }] } })).rejects.toThrow(BadRequestException)
  })

  it('exporte les seules fiches de la liste, au format de l’export existant', async () => {
    await service.create(ADMIN, { id: 'l', name: 'Visiteurs', criteria: { status: 'visiteur' } })
    const lines = (await service.exportCsv('l')).trim().split('\r\n')
    expect(lines).toHaveLength(2)
    expect(lines[0]).toContain('"Prénom";"Nom"')
    expect(lines[0]).toMatch(/"Remarques";"Nom du foyer";"Rôle dans le foyer";"Métier"$/)
    expect(lines[1]).toContain('"b";"Test"')
    expect(lines[1]).toMatch(/"Métier de b"$/)
  })

  it('modifier remplace tous les critères', async () => {
    await service.create(ADMIN, { id: 'l', name: 'Visiteurs', criteria: { status: 'visiteur' } })
    expect(await service.update('l', { name: 'Lyon', criteria: { city: 'Lyon' } })).toEqual({ id: 'l', name: 'Lyon', criteria: { city: 'Lyon' } })
  })

  it('refuse une liste sans critère ou qui vise un groupe inconnu, et répond 404 pour une liste inconnue', async () => {
    await expect(service.create(ADMIN, { name: 'Vide', criteria: {} })).rejects.toThrow('Choisissez au moins un critère.')
    await expect(service.create(ADMIN, { name: 'X', criteria: { groupId: 'inconnu' } })).rejects.toThrow(BadRequestException)
    expect(fake.lists.size).toBe(0)
    for (const call of [service.people('x'), service.exportCsv('x'), service.remove('x'), service.update('x', { name: 'X', criteria: { status: 'membre' } })])
      await expect(call).rejects.toThrow(NotFoundException)
  })
})

describe('validation', () => {
  const pipe = createValidationPipe()
  const check = (criteria: unknown, name = 'Liste') =>
    pipe.transform({ name, criteria }, { type: 'body', metatype: CreatePersonListDto }).then(
      () => [],
      (err: BadRequestException) => (err.getResponse() as { message: string[] }).message,
    )

  it('accepte tous les critères ensemble', async () => {
    const all: Required<ListCriteria> = {
      status: 'membre',
      tags: { values: ['Louange'], match: 'any' },
      city: 'Lyon',
      groupId: 'g',
      teamId: 't',
      age: { min: 18, max: 25 },
      joined: { from: '2026-01-01', to: '2026-12-31' },
      missing: ['email', 'phone', 'address'],
      household: false,
      custom: [{ fieldId: 'c1', empty: true }, { fieldId: 'c2', contains: 'x' }, { fieldId: 'c3', from: '2026-01-01', to: '2026-12-31' }, { fieldId: 'c4', flag: false }, { fieldId: 'c5', options: ['o1'] }],
    }
    expect(await check(all)).toEqual([])
  })

  it('refuse les notes de suivi et les dons comme critères', async () => {
    expect(await check({ notes: 'x' })).toEqual(['Champ non reconnu : « notes ».'])
    expect(await check({ donations: true })).toEqual(['Champ non reconnu : « donations ».'])
    expect(await check({ missing: ['notes'] })).toEqual(['Critères › Coordonnée manquante : choix non reconnu.'])
  })

  it('refuse les valeurs mal formées, en français', async () => {
    expect(await check({ status: 'membre' }, ' ')).toEqual(['Le nom de la liste est obligatoire.'])
    expect(await check({ age: { min: -1 } })).toEqual(['Critères › Tranche d’âge › Âge minimum : 0 au minimum.'])
    expect(await check({ joined: { from: '2026-02-31' } })).toEqual(['Critères › Date d’arrivée › Du : date invalide.'])
    expect(await check({ tags: { values: ['A'], match: 'none' } })).toHaveLength(1)
    expect(await check({ custom: [{ fieldId: 'c', from: '2026-02-31' }] })).toEqual(['Critères › Champ personnalisé 1 › Du : date invalide.'])
    expect(await check({ custom: [{ fieldId: 'c', empty: false }] })).toEqual(['Critères › Champ personnalisé 1 › Champ non renseigné : choix non reconnu.'])
    expect(await check({ custom: [{ fieldId: 'c', flag: null }] })).toEqual(['Critères › Champ personnalisé 1 › Oui ou non : champ obligatoire.'])
    expect(await check({ custom: [{ fieldId: 'c', flag: true }, { fieldId: 'c', flag: false }] })).toEqual(['Critères › Champ personnalisé : la liste contient un doublon.'])
    expect(await check('tout')).not.toEqual([])
    expect(await check(undefined)).not.toEqual([])
  })
})

describe('droits', () => {
  it.each(['create', 'update', 'remove', 'people'] as const)('%s : admin seulement', (handler) => {
    const context = (role: string) =>
      ({
        getHandler: () => PersonListsController.prototype[handler],
        getClass: () => PersonListsController,
        switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
      }) as unknown as ExecutionContext
    const guard = new RolesGuard(new Reflector())
    expect(() => guard.canActivate(context('member'))).toThrow(ForbiddenException)
    expect(guard.canActivate(context('admin'))).toBe(true)
  })

  it('/bootstrap : les listes pour un admin, rien pour un membre', async () => {
    const asked: string[] = []
    const prisma = new Proxy(
      {},
      {
        get: (_, model) => model === '$queryRaw' ? async () => [] : ({
          findMany: async () => {
            asked.push(String(model))
            return model === 'personList' ? [{ id: 'l', name: 'Liste Test', criteria: { status: 'membre' }, createdAt: new Date() }] : []
          },
          groupBy: async () => [],
        }),
      },
    ) as unknown as PrismaService
    const load = (role: 'admin' | 'member') =>
      new BootstrapService(prisma, { get: async () => ({}) } as unknown as OrganizationService).load({ id: 'u', email: 'x@exemple.fr', role, personId: 'moi' })

    expect('personLists' in (await load('member'))).toBe(false)
    expect(asked).not.toContain('personList')
    expect((await load('admin')).personLists).toEqual([{ id: 'l', name: 'Liste Test', criteria: { status: 'membre' } }])
  })
})
