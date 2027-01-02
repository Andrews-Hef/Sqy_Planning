import 'reflect-metadata'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ForbiddenException, type ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { AuthUser, MergeChoices, MergeRequest } from '@rassemble/shared'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { beforeEach, describe, expect, it } from 'vitest'
import { RolesGuard } from '../auth/guards'
import { RegistrationsService } from '../calendar/registrations.controller'
import { Prisma } from '../generated/prisma/client'
import { combineAnswers, combinePreferences, combineSignUps, NOTES_MAX, settleValues } from '../people/merge'
import { MergeController, MergeDto, MergeService } from '../people/merge.controller'
import { RELATIONS } from '../people/merge-relations'
import type { PrismaService } from '../prisma/prisma.service'

type Row = Record<string, unknown>
type Where = Record<string, unknown>

/** `a_b: { a, b }` is Prisma's name for a composite key. */
const flat = (where: Where): Where => Object.assign({}, ...Object.entries(where).map(([k, v]) => (k.includes('_') ? v : { [k]: v })))
const matches = (row: Row, where: Where = {}) =>
  Object.entries(flat(where)).every(([k, v]) => (v !== null && typeof v === 'object' && 'in' in v ? (v.in as unknown[]).includes(row[k]) : row[k] === v))

/** One table in memory, with its uniqueness rule. Included rows (plan, event…) are stored in place. */
class Table {
  rows: Row[] = []
  constructor(private readonly unique?: string[]) {}

  private check() {
    if (!this.unique) return
    const keys = this.rows.filter((r) => this.unique!.every((c) => r[c] !== null)).map((r) => this.unique!.map((c) => r[c]).join('|'))
    if (new Set(keys).size !== keys.length) throw new Prisma.PrismaClientKnownRequestError('Unique', { code: 'P2002', clientVersion: 'test' })
  }
  private patch(row: Row, data: Row) {
    for (const [k, v] of Object.entries(data)) row[k] = v !== null && typeof v === 'object' && 'increment' in v ? (row[k] as number) + (v.increment as number) : v
  }
  findMany = async ({ where }: { where?: Where } = {}) => this.rows.filter((r) => matches(r, where)).map((r) => ({ ...r }))
  findUnique = async ({ where }: { where: Where }) => (await this.findMany({ where }))[0] ?? null
  findFirst = this.findUnique
  count = async ({ where }: { where: Where }) => this.rows.filter((r) => matches(r, where)).length
  update = async ({ where, data }: { where: Where; data: Row }) => {
    const row = this.rows.find((r) => matches(r, where))
    if (!row) throw new Prisma.PrismaClientKnownRequestError('Missing', { code: 'P2025', clientVersion: 'test' })
    this.patch(row, data)
    this.check()
    return row
  }
  updateMany = async ({ where, data }: { where: Where; data: Row }) => {
    for (const row of this.rows.filter((r) => matches(r, where))) this.patch(row, data)
    this.check()
  }
  deleteMany = async ({ where }: { where: Where }) => {
    this.rows = this.rows.filter((r) => !matches(r, where))
  }
  delete = this.deleteMany
  aggregate = async ({ where }: { where: Where }) => {
    const rows = await this.findMany({ where })
    const sum = (c: string) => rows.reduce((n, r) => n + Number(r[c] ?? 0), 0)
    return { _count: rows.length, _sum: { amount: sum('amount'), seats: sum('seats') } }
  }
}

/** Relation of Person → its table and column. */
const LINKS = {
  donations: ['donation', 'personId'],
  pastoralNotes: ['pastoralNote', 'personId'],
  assignments: ['assignment', 'personId'],
  planItems: ['planItem', 'personId'],
  teamsLed: ['team', 'leaderId'],
  memberships: ['groupMember', 'personId'],
  groupsLed: ['group', 'leaderId'],
  messages: ['groupMessage', 'personId'],
  privateFirst: ['privateConversation', 'firstId'],
  privateSecond: ['privateConversation', 'secondId'],
  privateMessages: ['privateMessage', 'senderId'],
  reportsAbout: ['privateMessageReport', 'authorId'],
  reportsMade: ['privateMessageReport', 'reporterId'],
  registrations: ['registration', 'personId'],
  checkIns: ['checkIn', 'personId'],
  unavailabilities: ['unavailability', 'personId'],
  servicePreference: ['servicePreference', 'personId'],
  announcements: ['announcement', 'authorId'],
  eventRequests: ['eventRequest', 'authorId'],
  tasks: ['task', 'personId'],
  pathwayFollowUps: ['pathwayFollowUp', 'personId'],
  customValues: ['customValue', 'personId'],
  formResponses: ['formResponse', 'personId'],
  meetingResponses: ['groupMeetingResponse', 'personId'],
  joinRequests: ['groupJoinRequest', 'personId'],
  household: ['householdMember', 'personId'],
  user: ['user', 'personId'],
} as const satisfies Record<keyof typeof RELATIONS, readonly [string, string]>
type Relation = keyof typeof LINKS
type TableName = (typeof LINKS)[Relation][0]

class FakeDb {
  people = new Table()
  tables: Record<TableName, Table> = {
    donation: new Table(),
    pastoralNote: new Table(),
    assignment: new Table(['planId', 'personId']),
    planItem: new Table(),
    team: new Table(),
    groupMember: new Table(['groupId', 'personId']),
    group: new Table(),
    groupMessage: new Table(),
    privateConversation: new Table(['firstId', 'secondId']),
    privateMessage: new Table(),
    privateMessageReport: new Table(),
    registration: new Table(['eventId', 'personId']),
    checkIn: new Table(['personId', 'eventId']),
    unavailability: new Table(),
    servicePreference: new Table(['personId']),
    announcement: new Table(),
    eventRequest: new Table(),
    task: new Table(),
    pathwayFollowUp: new Table(['pathwayId', 'personId', 'active']),
    customValue: new Table(['personId', 'fieldId']),
    formResponse: new Table(['formId', 'personId']),
    groupMeetingResponse: new Table(['meetingId', 'personId']),
    groupJoinRequest: new Table(['groupId', 'personId']),
    householdMember: new Table(['personId']),
    user: new Table(['personId']),
  }
  households = new Table()
  calendarEvent = new Table()
  /** Raw SQL (the locks), in order. */
  sql: string[] = []

  linked(relation: Relation, personId: string) {
    const [table, column] = LINKS[relation]
    return this.tables[table].rows.filter((r) => r[column] === personId)
  }

  person = {
    findMany: this.people.findMany,
    update: this.people.update,
    findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
      const { user, household, servicePreference, ...lists } = Object.fromEntries((Object.keys(LINKS) as Relation[]).map((r) => [r, this.linked(r, where.id).length]))
      return { _count: lists, user: user ? {} : null, household: household ? {} : null, servicePreference: servicePreference ? {} : null }
    },
    /** Like the database: whatever is still linked is lost with the fiche. */
    delete: async ({ where }: { where: { id: string } }) => {
      await this.people.deleteMany({ where })
      for (const [table, column] of Object.values(LINKS)) await this.tables[table].deleteMany({ where: { [column]: where.id } })
    },
  }
  household = {
    deleteMany: async ({ where }: { where: { id: string } }) => {
      if (!this.tables.householdMember.rows.some((m) => m.householdId === where.id)) await this.households.deleteMany({ where: { id: where.id } })
    },
  }
  $queryRaw = async (sql: TemplateStringsArray, ...values: (string | string[])[]) => {
    this.sql.push(`${sql.join('?')} ${values.join(',')}`)
    return sql[0].includes('"registrations"') ? this.tables.registration.rows.map((r) => ({ id: r.eventId })) : []
  }

  private all = () => [this.people, this.households, this.calendarEvent, ...Object.values(this.tables)]
  /** Rolls everything back on error. */
  $transaction = async <T>(fn: (tx: unknown) => Promise<T>) => {
    const before = this.all().map((t) => t.rows.map((r) => ({ ...r })))
    try {
      return await fn(this.client)
    } catch (err) {
      this.all().forEach((t, i) => (t.rows = before[i]))
      throw err
    }
  }
  get client() {
    return Object.assign(Object.create(this) as this, this.tables)
  }
}

const d = (day: number) => new Date(Date.UTC(2026, 0, day, 10))
const ME: AuthUser = { id: 'u-admin', email: 'x@exemple.fr', role: 'admin', personId: 'p-admin', permissions: ['giving', 'pastoral'] }
const KEEP: MergeChoices = {
  firstName: 'kept',
  lastName: 'kept',
  gender: 'kept',
  email: 'kept',
  phone: 'kept',
  address: 'kept',
  city: 'kept',
  birthdate: 'kept',
  status: 'kept',
  joinedAt: 'kept',
  tags: 'both',
  notes: 'both',
}
const fiche = (id: string, patch: Row = {}): Row => ({
  id,
  firstName: 'Zoé',
  lastName: 'Exemple',
  gender: 'F',
  email: `${id}@exemple.fr`,
  phone: '',
  address: '',
  city: '',
  birthdate: null,
  status: 'membre',
  tags: [],
  joinedAt: d(1),
  keptSince: d(1),
  notes: null,
  ...patch,
})

let db: FakeDb
let service: MergeService
const put = (table: TableName, ...rows: Row[]) => db.tables[table].rows.push(...rows)
const rows = (table: TableName) => db.tables[table].rows
const merge = (choices: Partial<MergeChoices> = {}, customChoices?: MergeRequest['customChoices']) => service.merge(ME, 'k', { absorbedId: 'a', choices: { ...KEEP, ...choices }, customChoices })
const preview = () => service.preview(ME, { kept: 'k', absorbed: 'a' })

beforeEach(() => {
  db = new FakeDb()
  db.people.rows = [fiche('k'), fiche('a'), fiche('autre')]
  const prisma = db.client as unknown as PrismaService
  service = new MergeService(prisma, new RegistrationsService(prisma))
})

const schema = readFileSync(join(process.cwd(), 'prisma/schema.prisma'), 'utf8')
const models = new Set([...schema.matchAll(/^model (\w+) \{/gm)].map((m) => m[1]))
const relations = [...(schema.match(/^model Person \{$([\s\S]*?)^\}/m)?.[1] ?? '').matchAll(/^ {2}(\w+)\s+(\w+)/gm)].filter(([, name, type]) => models.has(type) && name !== 'statusChoice').map(([, name]) => name)

describe('fusion : aucune relation oubliée', () => {
  it('toutes les relations de Person dans schema.prisma sont traitées', () => {
    expect(relations.length).toBeGreaterThanOrEqual(13)
    // Une nouvelle relation ? L'ajouter à RELATIONS (merge-relations.ts) et à LINKS ci-dessus.
    expect(Object.keys(RELATIONS).sort()).toEqual([...relations].sort())
  })

  const ROW: Record<Relation, Row> = {
    donations: { amount: 12.5 },
    pastoralNotes: {},
    assignments: { planId: 'p1', teamId: 't1', position: 'Chant', status: 'pending' },
    planItems: {},
    teamsLed: {},
    memberships: { groupId: 'g1', joinedAt: d(2) },
    groupsLed: {},
    messages: { text: 'Bonjour' },
    // Sorted by id: « 0 » comes before every fiche of these tests, « z » after.
    privateFirst: { secondId: 'z', firstRead: 0, secondRead: 0 },
    privateSecond: { firstId: '0', firstRead: 0, secondRead: 0 },
    privateMessages: { text: 'Bonjour' },
    reportsAbout: {},
    reportsMade: {},
    registrations: { eventId: 'e1', seats: 1, answer: '', status: 'confirmed', createdAt: d(2) },
    checkIns: { eventId: 'e1', checkedInAt: d(2) },
    unavailabilities: {},
    servicePreference: { maxPerMonth: 2, serviceTypes: [], moments: [], withHousehold: false },
    announcements: {},
    eventRequests: {},
    tasks: {},
    pathwayFollowUps: { pathwayId: 'v1', active: true, step: { position: 0 } },
    customValues: { fieldId: 'c1', text: 'Oui' },
    formResponses: { formId: 'f1', updatedAt: d(2), form: { title: 'Repas' } },
    meetingResponses: { meetingId: 'm1', answer: 'yes', updatedAt: d(2) },
    joinRequests: { groupId: 'g1', message: '', status: 'pending', createdAt: d(2), reviewedAt: null },
    household: { householdId: 'f1', role: 'enfant' },
    user: { tokenVersion: 4 },
  }
  /** The preview is read by an admin: it does not count these. */
  const SILENT: Relation[] = ['privateFirst', 'privateSecond', 'reportsAbout', 'reportsMade']
  it.each(Object.keys(LINKS) as Relation[])('%s : rattachée à la fiche gardée, jamais perdue', async (relation) => {
    const [table, column] = LINKS[relation]
    put(table, { id: 'x', [column]: 'a', ...ROW[relation] }, { id: 'y', [column]: 'autre', ...ROW[relation] })
    expect((await preview()).relations).toMatchObject(SILENT.includes(relation) ? [] : [{ key: relation, moved: 1, merged: 0 }])
    expect(rows(table).map((r) => r[column])).toEqual(['a', 'autre'])

    await merge()
    expect(rows(table).map((r) => [r.id, r[column]])).toEqual([
      ['x', 'k'],
      ['y', 'autre'],
    ])
    expect(db.people.rows.map((p) => p.id)).toEqual(['k', 'autre'])
  })

  it('sans le droit « Dons », l’aperçu ne dit rien des dons, mais ils suivent la fiche', async () => {
    put('donation', { id: 'd', personId: 'a', amount: 10 })
    delete ME.permissions
    try {
      expect((await preview()).relations).toEqual([])
      await merge()
    } finally {
      ME.permissions = ['giving', 'pastoral']
    }
    expect(rows('donation')).toMatchObject([{ personId: 'k' }])
  })

  it('annule tout si quelque chose reste lié à la fiche absorbée', async () => {
    put('donation', { id: 'd', personId: 'a', amount: 10 })
    db.tables.donation.updateMany = async () => {}
    await expect(merge()).rejects.toThrow('Rien n’a été modifié')
    expect(db.people.rows).toHaveLength(3)
    expect(rows('donation')).toMatchObject([{ personId: 'a' }])
  })
})

describe('fusion : conflits d’unicité', () => {
  it('même groupe : une seule inscription, la plus ancienne date', async () => {
    put('groupMember', { groupId: 'g1', personId: 'k', joinedAt: d(9) }, { groupId: 'g1', personId: 'a', joinedAt: d(3) }, { groupId: 'g2', personId: 'a', joinedAt: d(4) })
    expect((await preview()).relations).toEqual([{ key: 'memberships', label: 'Groupes', moved: 1, merged: 1 }])
    await merge()
    expect(rows('groupMember')).toEqual([
      { groupId: 'g1', personId: 'k', joinedAt: d(3) },
      { groupId: 'g2', personId: 'k', joinedAt: d(4) },
    ])
  })

  it.each([
    [d(5), d(3), 'k1'],
    [d(3), d(5), 'a1'],
    [d(4), d(4), 'k1'],
  ])('même formulaire : la réponse la plus récente est gardée, entière (%o, %o → %s)', async (kept, absorbed, stays) => {
    const form = { title: 'Repas' }
    put('formResponse', { id: 'k1', formId: 'f1', personId: 'k', updatedAt: kept, form }, { id: 'a1', formId: 'f1', personId: 'a', updatedAt: absorbed, form }, { id: 'a2', formId: 'f2', personId: 'a', updatedAt: d(1), form })
    const { relations, warnings } = await preview()
    expect(relations).toEqual([{ key: 'formResponses', label: 'Réponses aux formulaires', moved: 1, merged: 1 }])
    expect(warnings).toEqual([expect.stringContaining(`« Repas » : les deux fiches ont répondu. Seule la réponse la plus récente, du ${kept < absorbed ? 5 : kept.getUTCDate()} janvier 2026`)])
    await merge()
    expect(rows('formResponse').map((r) => [r.id, r.personId])).toEqual([[stays, 'k'], ['a2', 'k']])
  })

  const post = (id: string, personId: string, patch: Row = {}) => ({
    id,
    personId,
    planId: 'p1',
    teamId: 't1',
    position: 'Chant',
    status: 'pending',
    plan: { title: 'Culte', date: d(4) },
    team: { name: 'Louange' },
    ...patch,
  })

  it.each([
    ['pending', 'confirmed', 'confirmed'],
    ['confirmed', 'declined', 'confirmed'],
    ['declined', 'confirmed', 'confirmed'],
    ['pending', 'declined', 'declined'],
    ['pending', 'pending', 'pending'],
  ] as const)('même plan, équipe et poste : %s + %s → %s', async (a, b, expected) => {
    expect(combineAnswers(a, b)).toBe(expected)
    put('assignment', post('1', 'k', { status: a }), post('2', 'a', { status: b }))
    expect((await preview()).warnings).toHaveLength(a === b ? 0 : 1)
    await merge()
    expect(rows('assignment')).toMatchObject([{ id: '1', personId: 'k', status: expected }])
  })

  it.each([{ position: 'Piano' }, { teamId: 't2' }])('même plan, poste différent (%o) : refus clair, rien n’est modifié', async (patch) => {
    put('assignment', post('1', 'k'), post('2', 'a', patch))
    put('donation', { id: 'd', personId: 'a', amount: 10 })
    expect((await preview()).blockers).toEqual([expect.stringContaining('« Culte » du 4 janvier 2026')])
    await expect(merge()).rejects.toMatchObject({ status: 409 })
    expect(rows('assignment').map((r) => r.personId)).toEqual(['k', 'a'])
    expect(rows('donation')[0].personId).toBe('a')
  })

  const signUp = (id: string, personId: string, patch: Row = {}) => ({ id, eventId: 'e1', personId, seats: 1, answer: '', status: 'confirmed', createdAt: d(5), event: { title: 'Sortie' }, ...patch })

  it('même événement : la place confirmée l’emporte, sans perdre de réponse', async () => {
    db.calendarEvent.rows = [{ id: 'e1', registrationEnabled: true, capacity: 2 }]
    put('registration', signUp('1', 'k', { status: 'waitlist', seats: 4, answer: 'Noix' }), signUp('2', 'a', { seats: 2, answer: 'Lait', createdAt: d(2) }))
    await merge()
    expect(rows('registration')).toMatchObject([{ id: '1', personId: 'k', status: 'confirmed', seats: 2, answer: 'Noix / Lait', createdAt: d(2) }])
  })

  it('même événement : les places libérées vont à la liste d’attente, sous verrou', async () => {
    db.calendarEvent.rows = [{ id: 'e1', registrationEnabled: true, capacity: 3 }]
    put('registration', signUp('1', 'k', { seats: 2 }), signUp('2', 'a'), signUp('3', 'autre', { status: 'waitlist' }))
    await merge()
    expect(rows('registration')).toMatchObject([
      { id: '1', seats: 2, status: 'confirmed' },
      { id: '3', personId: 'autre', status: 'confirmed' },
    ])
    expect(db.sql[0]).toContain('custom-fields')
    expect(db.sql[2]).toContain('registrations:e1')
  })

  it('deux inscriptions de même état : le plus grand nombre de places, jamais la somme', () => {
    const s = { seats: 2, answer: 'Oui', status: 'waitlist' as const, createdAt: d(3) }
    expect(combineSignUps(s, { ...s, seats: 3, createdAt: d(2) })).toEqual({ seats: 3, answer: 'Oui', status: 'waitlist', createdAt: d(2) })
  })

  it('présence en double : une seule, avec la première arrivée ; sans événement connu, les deux restent', async () => {
    put(
      'checkIn',
      { id: '1', personId: 'k', eventId: 'e1', checkedInAt: null },
      { id: '2', personId: 'a', eventId: 'e1', checkedInAt: d(3) },
      { id: '3', personId: 'k', eventId: null, checkedInAt: d(1) },
      { id: '4', personId: 'a', eventId: null, checkedInAt: d(1) },
    )
    expect((await preview()).relations).toMatchObject([{ key: 'checkIns', moved: 1, merged: 1 }])
    await merge()
    expect(rows('checkIn').map((r) => [r.id, r.personId, r.checkedInAt])).toEqual([
      ['1', 'k', d(3)],
      ['3', 'k', d(1)],
      ['4', 'k', d(1)],
    ])
  })

  it.each([
    ['no', 'yes', 'yes'],
    ['yes', 'no', 'yes'],
    ['maybe', 'no', 'no'],
  ])('même rencontre : %s puis %s → %s (présent l’emporte, sinon la dernière réponse)', async (k, a, expected) => {
    put('groupMeetingResponse', { meetingId: 'm1', personId: 'k', answer: k, updatedAt: d(2) }, { meetingId: 'm1', personId: 'a', answer: a, updatedAt: d(5) })
    expect((await preview()).relations).toMatchObject([{ key: 'meetingResponses', moved: 0, merged: 1 }])
    await merge()
    expect(rows('groupMeetingResponse')).toMatchObject([{ meetingId: 'm1', personId: 'k', answer: expected }])
  })

  it('deux demandes pour le même groupe : celle qui attend encore l’emporte', async () => {
    put('groupJoinRequest', { id: 'x', groupId: 'g1', personId: 'k', message: 'Avant', status: 'rejected', createdAt: d(2), reviewedAt: d(3) }, { id: 'y', groupId: 'g1', personId: 'a', message: 'Ici', status: 'pending', createdAt: d(1), reviewedAt: null })
    expect((await preview()).relations).toMatchObject([{ key: 'joinRequests', moved: 0, merged: 1 }])
    await merge()
    expect(rows('groupJoinRequest')).toMatchObject([{ id: 'x', personId: 'k', message: 'Ici', status: 'pending', reviewedAt: null }])
  })

  it.each([
    ['k', 'a'],
    ['a', 'k'],
  ])('membre d’un côté, demande de l’autre (%s, %s) : la demande disparaît', async (member, author) => {
    put('groupMember', { groupId: 'g1', personId: member, joinedAt: d(1) })
    put('groupJoinRequest', { id: 'x', groupId: 'g1', personId: author, message: '', status: 'pending', createdAt: d(2), reviewedAt: null })
    expect((await preview()).warnings).toEqual([expect.stringContaining('en fait déjà partie')])
    await merge()
    expect(rows('groupJoinRequest')).toEqual([])
    expect(rows('groupMember')).toMatchObject([{ groupId: 'g1', personId: 'k' }])
  })

  it('deux foyers : celui de la fiche gardée reste, l’autre disparaît seulement s’il est vide', async () => {
    db.households.rows = [{ id: 'f1' }, { id: 'f2' }]
    put('householdMember', { personId: 'k', householdId: 'f1', role: 'adulte', household: { name: 'Un' } }, { personId: 'a', householdId: 'f2', role: 'adulte', household: { name: 'Deux' } })
    expect((await preview()).warnings).toEqual([expect.stringContaining('« Un » est gardé')])
    await merge()
    expect(rows('householdMember')).toMatchObject([{ personId: 'k', householdId: 'f1' }])
    expect(db.households.rows).toEqual([{ id: 'f1' }])
  })

  it('deux foyers : les autres membres du foyer quitté y restent', async () => {
    db.households.rows = [{ id: 'f1' }, { id: 'f2' }]
    put('householdMember', ...[['k', 'f1'], ['a', 'f2'], ['autre', 'f2']].map(([personId, householdId]) => ({ personId, householdId, household: { name: householdId } })))
    await merge()
    expect(db.households.rows).toHaveLength(2)
    expect(rows('householdMember').map((r) => r.personId)).toEqual(['k', 'autre'])
  })

  it('deux préférences de service : la limite la plus basse et tous les types, avec un avertissement', async () => {
    const types = (...ids: string[]) => ids.map((id) => ({ id }))
    put('servicePreference', { personId: 'k', maxPerMonth: null, serviceTypes: types('t1'), moments: ['evening'], withHousehold: false }, { personId: 'a', maxPerMonth: 2, serviceTypes: types('t1', 't2'), moments: ['morning', 'evening'], withHousehold: true })
    expect(await preview()).toMatchObject({ relations: [{ key: 'servicePreference', moved: 0, merged: 1 }], warnings: [expect.stringContaining('la plus basse')] })
    await merge()
    expect(rows('servicePreference')).toEqual([{ personId: 'k', maxPerMonth: 2, serviceTypes: { set: types('t1', 't2') }, moments: ['morning', 'evening'], withHousehold: true }])
    expect(combinePreferences({ maxPerMonth: 3, serviceTypes: [], moments: [], withHousehold: false }, { maxPerMonth: 1, serviceTypes: [], moments: [], withHousehold: false })).toEqual({ maxPerMonth: 1, serviceTypes: [], moments: [], withHousehold: false })
  })

  it('même foyer : une seule place, sans avertissement', async () => {
    db.households.rows = [{ id: 'f1' }]
    put('householdMember', ...['k', 'a'].map((personId) => ({ personId, householdId: 'f1', household: { name: 'Un' } })))
    expect(await preview()).toMatchObject({ relations: [{ key: 'household', merged: 1 }], warnings: [] })
    await merge()
    expect(rows('householdMember').map((r) => r.personId)).toEqual(['k'])
    expect(db.households.rows).toHaveLength(1)
  })
})

describe('fusion : champs personnalisés', () => {
  const value = (personId: string, fieldId: string, patch: Row) => ({ personId, fieldId, text: null, date: null, flag: null, optionId: null, choices: [], ...patch })
  const kept = () => rows('customValue').filter((r) => r.personId === 'k')

  it('une valeur présente d’un seul côté est gardée, sans rien demander ; « non » en est une', async () => {
    put('customValue', value('k', 'c1', { text: 'Ici' }), value('a', 'c2', { flag: false }), value('autre', 'c1', { text: 'Ailleurs' }))
    expect((await preview()).relations).toEqual([{ key: 'customValues', label: 'Champs personnalisés', moved: 1, merged: 0 }])
    await merge()
    expect(rows('customValue')).toMatchObject([
      { personId: 'k', fieldId: 'c1', text: 'Ici' },
      { personId: 'k', fieldId: 'c2', flag: false },
      { personId: 'autre', fieldId: 'c1', text: 'Ailleurs' },
    ])
  })

  it('la même valeur des deux côtés n’en fait qu’une, sans rien demander', async () => {
    put('customValue', value('k', 'c1', { date: d(3) }), value('a', 'c1', { date: d(3) }))
    await merge()
    expect(rows('customValue')).toMatchObject([{ personId: 'k', date: d(3) }])
  })

  it('plusieurs choix : les mêmes dans un autre ordre ne demandent rien, sinon il faut choisir', async () => {
    const ticked = (...ids: string[]) => ({ choices: ids.map((optionId) => ({ optionId })) })
    put('customValue', value('k', 'c1', ticked('fr', 'en')), value('a', 'c1', ticked('en', 'fr')), value('k', 'c2', ticked('fr')), value('a', 'c2', ticked('fr', 'en')))
    await expect(merge()).rejects.toMatchObject({ status: 409 })
    await merge({}, [{ fieldId: 'c2', source: 'absorbed' }])
    expect(rows('customValue')).toMatchObject([{ personId: 'k', fieldId: 'c1', ...ticked('fr', 'en') }, { personId: 'k', fieldId: 'c2', ...ticked('fr', 'en') }])
  })

  it.each([
    ['kept', true],
    ['absorbed', false],
  ] as const)('deux valeurs différentes : l’admin choisit (%s)', async (source, flag) => {
    put('customValue', value('k', 'c1', { flag: true }), value('a', 'c1', { flag: false }))
    await merge({}, [{ fieldId: 'c1', source }])
    expect(rows('customValue')).toMatchObject([{ personId: 'k', fieldId: 'c1', flag }])
  })

  it('deux valeurs différentes sans choix : refus, rien n’est modifié ni perdu', async () => {
    put('customValue', value('k', 'c1', { text: 'A' }), value('a', 'c1', { text: 'B' }))
    put('donation', { id: 'd', personId: 'a', amount: 10 })
    await expect(merge({}, [{ fieldId: 'c2', source: 'kept' }])).rejects.toMatchObject({ status: 409 })
    expect(rows('customValue').map((r) => r.text)).toEqual(['A', 'B'])
    expect(rows('donation')[0].personId).toBe('a')
    expect(db.people.rows).toHaveLength(3)
  })

  it('un choix sur une valeur d’un seul côté ne l’efface pas', async () => {
    put('customValue', value('k', 'c1', { text: 'A' }), value('a', 'c2', { text: 'B' }))
    await merge({}, [
      { fieldId: 'c1', source: 'absorbed' },
      { fieldId: 'c2', source: 'kept' },
    ])
    expect(kept().map((r) => r.text)).toEqual(['A', 'B'])
  })

  it('règle pure', () => {
    const pair = (key: string, k: string, a: string) => ({ key, kept: k, absorbed: a })
    const pairs = [pair('1', 'x', 'x'), pair('2', 'x', 'y'), pair('3', 'x', 'y'), pair('4', 'x', 'y')]
    expect(settleValues(pairs, (v) => v, new Map([['2', 'absorbed'], ['3', 'kept']]))).toEqual({ absorbed: ['2'], undecided: ['4'] })
  })
})

describe('fusion : comptes', () => {
  it('refuse quand les deux fiches ont un compte', async () => {
    put('user', { id: 'u1', personId: 'k', tokenVersion: 0 }, { id: 'u2', personId: 'a', tokenVersion: 0 })
    expect((await preview()).blockers).toEqual([expect.stringContaining('compte d’accès')])
    await expect(merge()).rejects.toMatchObject({ status: 409 })
    expect(db.people.rows).toHaveLength(3)
    expect(rows('user')).toHaveLength(2)
  })

  it('le compte de la fiche absorbée suit et ses sessions sont coupées', async () => {
    put('user', { id: 'u2', personId: 'a', tokenVersion: 4 })
    await merge()
    expect(rows('user')).toEqual([{ id: 'u2', personId: 'k', tokenVersion: 5 }])
  })

  it('le compte de la fiche gardée ne change pas', async () => {
    put('user', { id: 'u1', personId: 'k', tokenVersion: 4 })
    expect((await preview()).relations).toEqual([])
    await merge()
    expect(rows('user')).toEqual([{ id: 'u1', personId: 'k', tokenVersion: 4 }])
  })

  it('prévient l’admin quand c’est son propre compte', async () => {
    put('user', { id: ME.id, personId: 'a', tokenVersion: 0 })
    expect((await preview()).warnings).toEqual([expect.stringContaining('est le vôtre')])
  })
})

describe('fusion : les deux fiches suivent le même parcours', () => {
  const followUp = (id: string, personId: string, position: number, more: Row = {}) => put('pathwayFollowUp', { id, personId, pathwayId: 'v1', active: true, outcome: null, pathway: { name: 'Accueil' }, step: { position }, ...more })

  it.each([
    ['celui de la fiche gardée, plus avancé', 2, 1, 'x'],
    ['celui de la fiche absorbée, plus avancé', 1, 2, 'y'],
    ['celui de la fiche gardée, à étape égale', 1, 1, 'x'],
  ])('continue %s ; l’autre est arrêté et gardé', async (_, kept, absorbed, goesOn) => {
    followUp('x', 'k', kept)
    followUp('y', 'a', absorbed)
    const { relations, warnings } = await preview()
    expect(relations).toMatchObject([{ key: 'pathwayFollowUps', moved: 1, merged: 0 }])
    expect(warnings).toEqual([expect.stringContaining('« Accueil »')])
    await merge()
    expect(rows('pathwayFollowUp').map((r) => r.personId)).toEqual(['k', 'k'])
    expect(rows('pathwayFollowUp').filter((r) => r.active).map((r) => r.id)).toEqual([goesOn])
    expect(rows('pathwayFollowUp').find((r) => r.id !== goesOn)).toMatchObject({ active: null, outcome: 'stopped', endedAt: expect.any(Date), events: { create: { kind: 'stopped' } } })
  })

  it('un suivi fini ne gêne pas celui en cours : les deux restent tels quels', async () => {
    followUp('x', 'k', 3, { active: null, outcome: 'completed' })
    followUp('y', 'a', 0)
    expect((await preview()).warnings).toEqual([])
    await merge()
    expect(rows('pathwayFollowUp')).toMatchObject([{ id: 'x', personId: 'k', outcome: 'completed' }, { id: 'y', personId: 'k', active: true, outcome: null }])
  })
})

describe('fusion : champs de la fiche', () => {
  beforeEach(() => {
    db.people.rows = [fiche('k', { tags: ['Accueil', 'Chant'], notes: 'Note A' }), fiche('a', { phone: '06 00 00 00 00', tags: ['Chant', 'Son'], notes: 'Note B', joinedAt: d(9) })]
  })

  it('prend chaque valeur choisie, réunit les étiquettes et met les notes bout à bout', async () => {
    expect(await merge({ phone: 'absorbed', joinedAt: 'absorbed' })).toMatchObject({
      id: 'k',
      email: 'k@exemple.fr',
      phone: '06 00 00 00 00',
      joinedAt: '2026-01-09',
      tags: ['Accueil', 'Chant', 'Son'],
      notes: 'Note A\n\nNote B',
    })
  })

  it('garde les étiquettes ou les notes d’une seule fiche si demandé', async () => {
    expect(await merge({ tags: 'absorbed', notes: 'kept' })).toMatchObject({ tags: ['Chant', 'Son'], notes: 'Note A' })
  })

  it('ne répète pas une note identique', async () => {
    db.people.rows[1].notes = ' Note A '
    expect((await merge()).notes).toBe('Note A')
  })

  it('refuse des notes réunies trop longues, sans rien couper', async () => {
    db.people.rows[1].notes = 'x'.repeat(NOTES_MAX)
    await expect(merge()).rejects.toMatchObject({ status: 400 })
    expect(db.people.rows).toHaveLength(2)
  })
})

describe('fusion : demande et droits', () => {
  it('refuse la même fiche deux fois et une fiche inconnue', async () => {
    await expect(service.preview(ME, { kept: 'k', absorbed: 'k' })).rejects.toMatchObject({ status: 400 })
    await expect(service.merge(ME, 'k', { absorbedId: 'k', choices: KEEP })).rejects.toMatchObject({ status: 400 })
    await expect(service.merge(ME, 'k', { absorbedId: 'inconnue', choices: KEEP })).rejects.toMatchObject({ status: 404 })
    expect(db.people.rows).toHaveLength(3)
  })

  it('verrouille ce qui pointe vers les deux fiches, puis les fiches en dernier', async () => {
    await merge()
    const tables = db.sql.flatMap((sql) => (/FOR (NO KEY )?UPDATE/.test(sql) ? sql.match(/"id" FROM "(\w+)"/)![1] : []))
    expect(tables).toEqual(['households', 'groups', 'users', 'teams', 'plans', 'group_meetings', 'tasks', 'forms', 'pathway_follow_ups', 'pastoral_notes', 'private_conversations', 'plan_items', 'assignments', 'people'])
    expect(db.sql.at(-2)).toMatch(/FOR UPDATE k,a/)
    expect(db.sql.at(-1)).toMatch(/"service_types" .*FOR KEY SHARE/)
  })

  it('exige un choix valable pour chaque champ', async () => {
    const errors = async (choices: unknown) => (await validate(plainToInstance(MergeDto, { absorbedId: 'a', choices }))).length
    expect(await errors(KEEP)).toBe(0)
    expect(await errors(undefined)).toBe(1)
    expect(await errors({ ...KEEP, phone: 'both' })).toBe(1)
    for (const field of Object.keys(KEEP)) expect(await errors({ ...KEEP, [field]: undefined })).toBe(1)
  })

  it.each(['preview', 'merge'] as const)('%s : admin seulement', (handler) => {
    const can = (role: string) =>
      new RolesGuard(new Reflector()).canActivate({
        getHandler: () => MergeController.prototype[handler],
        getClass: () => MergeController,
        switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
      } as unknown as ExecutionContext)
    expect(() => can('member')).toThrow(ForbiddenException)
    expect(can('admin')).toBe(true)
  })
})
