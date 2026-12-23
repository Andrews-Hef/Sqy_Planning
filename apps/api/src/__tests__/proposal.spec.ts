import type { AuthUser } from '@rassemble/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ROLES } from '../auth/decorators'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import { createValidationPipe } from '../common/validation.pipe'
import type { OrganizationService } from '../organization/organization.controller'
import type { PrismaService } from '../prisma/prisma.service'
import { emptySeats, lineProblems, obstacle, propose, ranked, type ProposalTeam, type Situation, type Volunteer } from '../services/proposal'
import { ProposalController, ProposalDto, ProposalService } from '../services/proposal.controller'
import { PreferencesService, ServicePreferenceDto } from '../services/preferences.controller'

const at = (day: string, time = '09:00') => new Date(`${day}T${time}:00Z`)
const team = (id: string, positions: string[], over: Partial<ProposalTeam> = {}): ProposalTeam => ({ id, name: id, tag: id, leaderId: null, positions, serviceTypes: [{ id: 'culte' }], ...over })
const person = (id: string, tags: string[], over: Partial<Volunteer> = {}): Volunteer => ({
  id,
  firstName: 'Prénom',
  lastName: id,
  status: 'membre',
  tags,
  unavailable: false,
  services: [],
  maxPerMonth: null,
  preferredTypeIds: [],
  householdId: null,
  prefersHousehold: false,
  ...over,
})
const taken = (personId: string, position: string, status: 'confirmed' | 'pending' | 'declined' = 'confirmed', teamId = 'son') => ({ personId, teamId, position, status })
const situation = (people: Volunteer[], over: Partial<Situation['plan']> = {}, teams = [team('son', ['Console'])], servingHouseholds: string[] = []): Situation => ({
  plan: { date: at('2027-03-14'), serviceTypeId: 'culte', assignments: [], openPositions: [], ...over },
  teams,
  people,
  servingHouseholds,
})
const who = (s: Situation) => propose(s).lines.map((l) => `${l.position}:${l.personId}`)

describe('places à pourvoir', () => {
  it('un poste vide ou seulement refusé, jamais un poste pris', () => {
    const s = situation([], { assignments: [taken('a', 'A'), taken('b', 'B', 'pending'), taken('c', 'C', 'declined')] }, [team('son', ['A', 'B', 'C', 'D'])])
    expect(emptySeats(s).map((x) => [x.position, x.count])).toEqual([['C', 1], ['D', 1]])
  })

  it('suit le nombre de places d’un poste ouvert aux inscriptions', () => {
    const s = situation([], { assignments: [taken('a', 'A')], openPositions: [{ teamId: 'son', position: 'A', seats: 3 }] }, [team('son', ['A'])])
    expect(emptySeats(s).map((x) => x.count)).toEqual([2])
  })

  it('ignore une équipe qui ne sert pas sur ce type', () => {
    expect(emptySeats(situation([], {}, [team('son', ['A'], { serviceTypes: [{ id: 'jeunes' }] })]))).toEqual([])
  })
})

describe('personnes jamais proposées', () => {
  const { plan } = situation([])
  it('indisponible, ou déjà en service ce jour-là même à une autre heure', () => {
    expect(obstacle(person('a', []), plan)).toBeNull()
    expect(obstacle(person('a', [], { unavailable: true }), plan)).toBe('unavailable')
    expect(obstacle(person('a', [], { services: [at('2027-03-14', '18:00')] }), plan)).toBe('busy')
    expect(obstacle(person('a', [], { services: [at('2027-03-13')] }), plan)).toBeNull()
  })

  it('compare les jours et les mois au fuseau de l’église', () => {
    // 23:30 UTC on 13 March is already the 14th in Paris; on 31 March, already April.
    expect(obstacle(person('a', [], { services: [at('2027-03-13', '23:30')] }), plan)).toBe('busy')
    expect(obstacle(person('a', [], { maxPerMonth: 1, services: [at('2027-03-31', '23:30')] }), plan)).toBeNull()
  })

  it('au-delà de sa limite, services passés et à venir du même mois compris', () => {
    const services = [at('2027-02-28'), at('2027-03-07'), at('2027-03-28')]
    expect(obstacle(person('a', [], { maxPerMonth: 2, services }), plan)).toBe('limit')
    expect(obstacle(person('a', [], { maxPerMonth: 3, services }), plan)).toBeNull()
  })

  it('déjà sur la célébration, ou ayant refusé : sa réponse n’est jamais remplacée', () => {
    const busy = { ...plan, assignments: [taken('a', 'Piano'), taken('b', 'Console', 'declined')] }
    expect(obstacle(person('a', []), busy)).toBe('onPlan')
    expect(obstacle(person('b', []), busy)).toBe('declined')
  })

  it('inactive ou hors de l’équipe', () => {
    expect(who(situation([person('a', ['son'], { status: 'inactif' }), person('b', ['accueil'])]))).toEqual([])
  })
})

describe('ordre', () => {
  const order = (...people: Volunteer[]) => ranked(people, situation([]).plan).map((r) => r.person.id)

  it('jamais servi, puis le service le moins récent, puis le moins de services', () => {
    const often = person('a', [], { services: [at('2027-01-03'), at('2027-02-07')] })
    const once = person('b', [], { services: [at('2027-02-07')] })
    const longAgo = person('c', [], { services: [at('2026-12-06'), at('2026-11-01'), at('2026-10-04')] })
    expect(order(often, once, longAgo, person('d', []))).toEqual(['d', 'c', 'b', 'a'])
  })

  it('ne compte pas les services après la célébration', () => {
    expect(order(person('b', [], { services: [at('2027-01-03')] }), person('a', [], { services: [at('2027-04-04')] }))).toEqual(['a', 'b'])
  })

  it('en dernier, qui préfère d’autres types', () => {
    const other = person('a', [], { preferredTypeIds: ['jeunes'] })
    const recent = person('b', [], { preferredTypeIds: ['culte'], services: [at('2027-03-07')] })
    expect(order(other, recent)).toEqual(['b', 'a'])
    expect(propose(situation([{ ...other, tags: ['son'] }])).lines).toMatchObject([{ personId: 'a', prefersOtherTypes: true, servedCount: 0 }])
  })

  it('à égalité, nom, prénom puis identifiant, quel que soit l’ordre reçu', () => {
    const people = [person('3', [], { lastName: 'B' }), person('2', [], { lastName: 'A' }), person('1', [], { lastName: 'A' }), person('4', [], { lastName: 'A', firstName: 'Ada' })]
    expect(order(...people)).toEqual(['4', '1', '2', '3'])
    expect(order(...people.reverse())).toEqual(['4', '1', '2', '3'])
  })
})

describe('proposition', () => {
  it('une personne par célébration, et le même résultat pour les mêmes données', () => {
    const people = ['a', 'b', 'c'].map((id) => person(id, ['son']))
    const teams = [team('son', ['Console', 'Retours'])]
    const s = situation(people, {}, teams)
    expect(who(s)).toEqual(['Console:a', 'Retours:b'])
    expect(propose(situation([...people].reverse(), {}, teams))).toEqual(propose(s))
  })

  it('déplace une proposition pour remplir un poste de plus, sans écarter la première personne', () => {
    const s = situation([person('a', ['son', 'accueil']), person('b', ['son'])], {}, [team('son', ['Console']), team('accueil', ['Porte'])])
    expect(who(s)).toEqual(['Console:b', 'Porte:a'])
    expect(propose(s).empty).toEqual([])
  })

  it('donne la date et le nombre de services de l’année', () => {
    const s = situation([person('a', ['son'], { services: [at('2025-01-05'), at('2027-01-03'), at('2027-02-07')] })])
    expect(propose(s).lines).toEqual([{ personId: 'a', teamId: 'son', position: 'Console', lastServedOn: '2027-02-07', servedCount: 2, prefersOtherTypes: false }])
  })

  it('dit pourquoi un poste reste vide', () => {
    const reason = (people: Volunteer[], over = {}) => propose(situation(people, over)).empty.map((e) => e.reason)
    expect(reason([person('a', ['son'], { status: 'inactif' })])).toEqual(['L’équipe n’a aucun membre actif.'])
    const people = [person('a', ['son'], { unavailable: true }), person('b', ['son'], { unavailable: true }), person('c', ['son'], { services: [at('2027-03-14')] }), person('d', ['son'], { maxPerMonth: 1, services: [at('2027-03-07')] }), person('e', ['son'])]
    expect(reason(people, { assignments: [taken('e', 'Console', 'declined')] })).toEqual([
      'Aucun membre de l’équipe disponible : 1 a refusé, 2 indisponibles, 1 déjà en service ce jour-là, 1 au maximum souhaité ce mois-ci.',
    ])
    const two = propose(situation([person('a', ['son'])], {}, [team('son', ['A', 'B', 'C'])]))
    expect(two.empty).toMatchObject([{ position: 'B', seats: 1, reason: expect.stringContaining('1 déjà proposé à un autre poste') }, { position: 'C' }])
  })
})

describe('servir en famille', () => {
  const wishes = { householdId: 'f1', prefersHousehold: true }
  const son = [team('son', ['Console'])]
  const both = [team('son', ['Console', 'Retours'])]
  // « a » comes first without any wish: never served.
  const a = person('a', ['son'])
  const z = person('z', ['son'], { ...wishes, services: [at('2027-03-07')] })
  const lines = (s: Situation) => propose(s).lines.map((l) => [l.personId, l.withHousehold])

  it('passe devant quand le foyer sert ce jour-là, et le dit', () => {
    expect(lines(situation([a, z], {}, son))).toEqual([['a', undefined]])
    expect(lines(situation([a, z], {}, son, ['f1']))).toEqual([['z', 'serving']])
    expect(lines(situation([a, z], {}, son, ['f2']))).toEqual([['a', undefined]])
  })

  it('sans ce souhait ou sans foyer, rien ne change et rien n’est dit', () => {
    expect(lines(situation([a, { ...z, prefersHousehold: false }], {}, son, ['f1']))).toEqual([['a', undefined]])
    expect(lines(situation([a, { ...z, householdId: null }], {}, son, ['f1']))).toEqual([['a', undefined]])
    expect(lines(situation([z], {}, son))).toEqual([['z', undefined]])
  })

  it('suit une personne du foyer proposée sur la même célébration', () => {
    const relative = person('b', ['son'], { householdId: 'f1' })
    // Without the wish: a, then b, then c, then z.
    const c = person('c', ['son'])
    expect(lines(situation([a, relative, c, z], {}, [team('son', ['A', 'B', 'C'])]))).toEqual([['a', undefined], ['b', undefined], ['z', 'suggested']])
  })

  it('une seule personne du foyer proposée : rien à signaler', () => {
    expect(lines(situation([z, person('y', ['accueil'], { ...wishes })], {}, both))).toEqual([['z', undefined]])
  })

  it('reste une préférence : indisponibilité, conflit, limite, refus et types préférés passent avant', () => {
    for (const over of [{ unavailable: true }, { services: [at('2027-03-14')] }, { maxPerMonth: 1 }, { preferredTypeIds: ['jeunes'] }, { status: 'inactif' }]) {
      expect(lines(situation([a, { ...z, ...over }], {}, son, ['f1'])), JSON.stringify(over)).toEqual([['a', undefined]])
    }
    expect(lines(situation([a, z], { assignments: [taken('z', 'Console', 'declined')] }, son, ['f1']))).toEqual([['a', undefined]])
  })

  it('ne laisse jamais un poste vide de plus', () => {
    // z alone can hold the door; a and z the desk. z comes first and moves to leave the desk to a.
    const s = situation([a, { ...z, tags: ['son', 'accueil'] }], {}, [...son, team('accueil', ['Porte'])], ['f1'])
    expect(who(s)).toEqual(['Console:a', 'Porte:z'])
    expect(propose(s).empty).toEqual([])
  })

  it('même résultat quel que soit l’ordre reçu, et accepté tel quel', () => {
    const people = [a, z, person('b', ['son'], wishes), person('c', ['son'], { householdId: 'f2', prefersHousehold: true }), person('d', ['son'], { householdId: 'f2' })]
    const teams = [team('son', ['A', 'B', 'C', 'D'])]
    const s = situation(people, {}, teams)
    expect(propose(situation([...people].reverse(), {}, teams))).toEqual(propose(s))
    expect(lineProblems(propose(s).lines, s)).toEqual([])
  })
})

describe('nouvelle vérification avant d’enregistrer', () => {
  const line = { personId: 'a', teamId: 'son', position: 'Console' }
  const check = (p: Volunteer, over = {}, lines = [line]) => lineProblems(lines, situation([p], over))

  it('toute proposition est acceptée telle quelle', () => {
    const s = situation(['a', 'b', 'c'].map((id) => person(id, ['son'])), { openPositions: [{ teamId: 'son', position: 'Console', seats: 2 }] }, [team('son', ['Console', 'Retours'])])
    const { lines } = propose(s)
    expect(lines).toHaveLength(3)
    expect(lineProblems(lines, s)).toEqual([])
  })

  it('nomme la personne, le poste et la raison', () => {
    expect(check(person('a', ['son'], { unavailable: true }))).toEqual(['Console (son) : Prénom a est indisponible ce jour-là.'])
    expect(check(person('a', ['accueil']))).toEqual([expect.stringContaining('ne fait plus partie')])
    expect(check(person('a', ['son']), { assignments: [taken('z', 'Console')] })).toEqual(['Console : ce poste n’est plus à pourvoir.'])
  })

  it('refuse plus de lignes que de places', () => {
    expect(check(person('a', ['son']), {}, [line, line])).toHaveLength(1)
  })
})

const member: AuthUser = { id: 'u1', email: 's@exemple.fr', role: 'member', personId: 'sophie' }
const admin: AuthUser = { ...member, role: 'admin', personId: 'julien' }
const pipe = createValidationPipe()
const refusal = (metatype: new () => object, body: object) =>
  pipe.transform(body, { type: 'body', metatype }).then(() => undefined, (err) => (err.getResponse() as { message: string[] }).message)

describe('ProposalService', () => {
  let unavailabilities: object[]
  const createMany = vi.fn()
  const $queryRaw = vi.fn(async () => [])
  const row = { id: 'p', serviceTypeId: 'culte', title: 'Culte', series: null, items: [], assignments: [] as object[], openPositions: [] }
  let date: Date
  const fake = {
    $queryRaw,
    $transaction: <T>(fn: (tx: unknown) => Promise<T>) => fn(fake),
    plan: { findUnique: async ({ where }: { where: { id: string } }) => (where.id === 'p' ? { ...row, date } : null), findUniqueOrThrow: async () => ({ ...row, date }) },
    team: { findMany: async () => [team('son', ['Console'])] },
    person: { findMany: async () => [{ id: 'a', firstName: 'Ada', lastName: 'Exemple', status: 'membre', tags: ['son'], unavailabilities, assignments: [], servicePreference: null, household: null }] },
    assignment: { createMany, findMany: async () => [] },
  }
  const service = new ProposalService(fake as unknown as PrismaService)
  const lines = { assignments: [{ personId: 'a', teamId: 'son', position: 'Console' }] }

  beforeEach(() => {
    vi.clearAllMocks()
    unavailabilities = []
    date = new Date(Date.now() + 86_400_000)
  })

  it('propose sans rien enregistrer', async () => {
    expect((await service.preview(admin, 'p')).lines).toMatchObject([{ personId: 'a' }])
    expect(createMany).not.toHaveBeenCalled()
  })

  it('crée les affectations en attente, sous verrou', async () => {
    await service.accept('p', lines)
    expect(createMany).toHaveBeenCalledWith({ data: [{ planId: 'p', ...lines.assignments[0], status: 'pending' }] })
    expect($queryRaw).toHaveBeenCalledTimes(2)
  })

  it('n’enregistre rien si la situation a changé', async () => {
    unavailabilities = [{ id: 'x' }]
    await expect(service.accept('p', lines)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/Rien n’a été enregistré.*Ada Exemple est indisponible/) })
    expect(createMany).not.toHaveBeenCalled()
  })

  it('refuse une célébration commencée ou inconnue', async () => {
    await expect(service.preview(admin, 'inconnu')).rejects.toMatchObject({ status: 404 })
    date = new Date(Date.now() - 1000)
    await expect(service.preview(admin, 'p')).rejects.toMatchObject({ status: 400 })
    await expect(service.accept('p', lines)).rejects.toMatchObject({ status: 400 })
  })

  it('réservé aux admins ; une liste vide ou une personne en double est refusée', async () => {
    expect(Reflect.getMetadata(ROLES, ProposalController)).toEqual(['admin'])
    expect(await refusal(ProposalDto, lines)).toBeUndefined()
    expect(await refusal(ProposalDto, { assignments: [] })).toEqual(['Gardez au moins une ligne.'])
    expect(await refusal(ProposalDto, { assignments: [...lines.assignments, ...lines.assignments] })).toEqual(['Une personne n’a qu’un poste par célébration.'])
    expect(await refusal(ProposalDto, { assignments: [null] })).toBeDefined()
  })
})

describe('PreferencesService', () => {
  const upsert = vi.fn(async ({ create }: { create: { personId: string; maxPerMonth: number | null; withHousehold: boolean } }) => ({ ...create, serviceTypes: [{ id: 'culte' }] }))
  const deleteMany = vi.fn()
  const prisma = { person: { findUnique: async ({ where }: { where: { id: string } }) => (where.id === 'inconnue' ? null : where) }, servicePreference: { upsert, deleteMany } }
  const service = new PreferencesService(prisma as unknown as PrismaService)
  const wish = { maxPerMonth: 2, serviceTypeIds: ['culte'] }
  beforeEach(() => void vi.clearAllMocks())

  it('un membre change les siennes, jamais celles d’un autre ; un admin, celles de tous', async () => {
    expect(await service.save(member, 'sophie', wish)).toEqual({ personId: 'sophie', ...wish, withHousehold: false })
    await expect(service.save(member, 'marc', wish)).rejects.toMatchObject({ status: 403 })
    await expect(service.save({ ...member, permissions: ['planning'] }, 'marc', wish)).rejects.toMatchObject({ status: 403 })
    expect(upsert).toHaveBeenCalledTimes(1)
    expect(await service.save(admin, 'marc', wish)).toMatchObject({ personId: 'marc' })
    await expect(service.save(admin, 'inconnue', wish)).rejects.toMatchObject({ status: 404 })
  })

  it('ne garde rien quand il n’y a plus de préférence', async () => {
    expect(await service.save(member, 'sophie', { maxPerMonth: null, serviceTypeIds: [] })).toEqual({ personId: 'sophie', serviceTypeIds: [], withHousehold: false })
    expect(deleteMany).toHaveBeenCalledWith({ where: { personId: 'sophie' } })
    expect(upsert).not.toHaveBeenCalled()
  })

  it('servir en famille est une préférence à elle seule', async () => {
    expect(await service.save(member, 'sophie', { serviceTypeIds: [], withHousehold: true })).toMatchObject({ withHousehold: true })
    expect(deleteMany).not.toHaveBeenCalled()
    expect(await refusal(ServicePreferenceDto, { ...wish, withHousehold: 'oui' })).toEqual(['Servir en famille : oui ou non attendu.'])
    expect(await refusal(ServicePreferenceDto, { ...wish, withHousehold: null })).toHaveLength(1)
  })

  it('un membre ne charge que les siennes, un admin toutes', async () => {
    const asked: unknown[] = []
    const findMany = (model: string) => async (args?: { where?: unknown }) => {
      if (model === 'servicePreference') asked.push(args?.where)
      return []
    }
    const db = new Proxy({}, { get: (_, model: string) => model === '$queryRaw' ? async () => [] : ({ findMany: findMany(model), groupBy: async () => [] }) }) as unknown as PrismaService
    const bootstrap = new BootstrapService(db, { get: async () => ({}) } as unknown as OrganizationService)
    await bootstrap.load(member)
    await bootstrap.load(admin)
    expect(asked).toEqual([{ personId: 'sophie' }, {}])
  })

  it('exige un nombre entier de 1 à 31, sans champ libre', async () => {
    for (const maxPerMonth of [1, 31, null]) expect(await refusal(ServicePreferenceDto, { ...wish, maxPerMonth })).toBeUndefined()
    for (const maxPerMonth of [0, 32, 1.5, '2']) expect(await refusal(ServicePreferenceDto, { ...wish, maxPerMonth })).toHaveLength(1)
    expect(await refusal(ServicePreferenceDto, { ...wish, comment: 'texte' })).toEqual(['Champ non reconnu : « comment ».'])
  })
})
