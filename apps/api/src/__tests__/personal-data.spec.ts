import type { AuthUser } from '@rassemble/shared'
import 'reflect-metadata'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ForbiddenException, NotFoundException, type ExecutionContext } from '@nestjs/common'
import { HEADERS_METADATA } from '@nestjs/common/constants'
import { Reflector } from '@nestjs/core'
import { describe, expect, it } from 'vitest'
import { RolesGuard } from '../auth/guards'
import { PersonalDataController, PersonalDataService } from '../people/personal-data.controller'
import { GROUP_HIDDEN, NOTES_HIDDEN, NOTES_NONE, DONATIONS_HIDDEN, PASTORAL_HIDDEN, PERSONAL_DATA_SELECT, personalData, PRIVATE_HIDDEN, READ_APART, TASKS_HIDDEN, TASKS_NONE, type JournalRow, type PersonalDataRow } from '../people/personal-data'
import type { PrismaService } from '../prisma/prisma.service'

const d = new Date('2026-01-02T10:00:00Z')

/** Every relation filled, with a marker in each one, plus columns that must never come out. */
const row = {
  id: 'p1',
  firstName: 'Zoé',
  lastName: 'Exemple',
  gender: 'F',
  email: 'zoe@exemple.fr',
  phone: '06 00 00 00 00',
  address: '1 rue Inventée',
  city: 'Lyon',
  birthdate: d,
  status: 'membre',
  statusChoice: { name: 'M-statusChoice' },
  tags: ['Accueil'],
  joinedAt: d, keptSince: new Date('2026-01-01'),
  notes: 'NOTE-PRIVEE',
  user: { id: 'u1', accessRoles: [{ id: 'ID-ROLE', name: 'Responsable accueil', permissions: ['attendance'] }, { id: 'ID-ROLE-2', name: 'Responsable louange', permissions: ['songs'] }], calendarSubscription: { createdAt: d, tokenHash: 'SECRET-ABONNEMENT' }, reminderDevices: [{ createdAt: d, endpoint: 'SECRET-APPAREIL' }], directoryEntry: { showPhone: true, showEmail: false, showCity: false, showBirthday: false, createdAt: d }, email: 'zoe.compte@exemple.fr', role: 'member', createdAt: d, lastLoginAt: d, inviteExpiresAt: null, _count: { tasks: 3, pathwayFollowUps: 2 }, passwordHash: 'SECRET-HASH', inviteTokenHash: 'SECRET-JETON', tokenVersion: 987654 },
  household: { role: 'adulte', createdAt: d, household: { name: 'M-household' } },
  assignments: [{ position: 'Chant', status: 'confirmed', plan: { title: 'M-assignments', date: d }, team: { name: 'Louange' } }],
  planItems: [{ title: 'M-planItems', plan: { title: 'Culte', date: d } }],
  teamsLed: [{ name: 'M-teamsLed' }],
  unavailabilities: [{ startDate: d, endDate: d, reason: 'M-unavailabilities' }],
  servicePreference: { maxPerMonth: 2, moments: ['morning', 'evening'], withHousehold: true, serviceTypes: [{ name: 'M-servicePreference' }] },
  groupsLed: [{ name: 'M-groupsLed' }],
  memberships: [{ joinedAt: d, groupId: 'g1', group: { name: 'M-memberships' } }],
  joinRequests: [{ message: 'M-joinRequests', status: 'pending', createdAt: d, reviewedAt: null, group: { id: 'g2', name: 'Groupe', access: 'request' } }],
  meetingResponses: [{ answer: 'maybe', updatedAt: d, meeting: { start: d, group: { id: 'g1', name: 'M-meetingResponses', access: 'open' } } }],
  messages: [{ text: 'M-messages', sentAt: d, group: { id: 'g1', name: 'Groupe', access: 'open' } }],
  registrations: [{ seats: 2, answer: 'M-registrations', status: 'waitlist', createdAt: d, event: { title: 'Repas', start: d, registrationQuestion: 'Allergies ?' } }],
  checkIns: [{ eventName: 'M-checkIns', date: d, checkedInAt: null, childLeftAt: null, childPickedUpBy: '' }],
  donations: [{ amount: { toString: () => '12.50' }, fund: 'missions', method: 'cheque', date: d, recurring: false }],
  announcements: [
    { title: 'M-announcements', body: 'Texte', startDate: d, endDate: d, contact: 'Zoé', eventDate: null, eventTime: null, location: '', audience: '', link: '', channels: ['portail'], status: 'rejected', rejectionReason: 'Motif', createdAt: d, reviewedAt: d },
  ],
  eventRequests: [
    { title: 'M-eventRequests', start: d, durationMin: 60, location: '', description: '', room: { name: 'Salle 1' }, status: 'pending', rejectionReason: '', createdAt: d, reviewedAt: null },
  ],
  tasks: [{ title: 'M-tasks', details: 'DETAIL-PRIVE', dueDate: d, createdAt: d, doneAt: null }],
  pathwayFollowUps: [
    {
      outcome: 'stopped',
      enteredAt: d,
      endedAt: d,
      pathway: { name: 'M-pathwayFollowUps' },
      step: null,
      events: [{ kind: 'entered', at: d, step: { name: 'Contact' } }, { kind: 'entered', at: d, step: null }, { kind: 'stopped', at: d, step: null }],
    },
  ],
  pastoralNotes: [{ text: 'M-pastoralNotes', createdAt: d, editedAt: null }],
  customValues: [
    { text: 'M-customValues', date: null, flag: null, option: null, choices: [], field: { name: 'Métier' } },
    { text: null, date: d, flag: null, option: null, choices: [], field: { name: 'Charte' } },
    { text: null, date: null, flag: false, option: null, choices: [], field: { name: 'Permis' } },
    { text: null, date: null, flag: null, option: { name: 'M' }, choices: [], field: { name: 'Taille' } },
    { text: null, date: null, flag: null, option: null, choices: [{ option: { name: 'Français' } }, { option: { name: 'Créole' } }], field: { name: 'Langues parlées' } },
  ],
  formResponses: [
    {
      createdAt: d,
      updatedAt: d,
      form: { title: 'M-formResponses' },
      answers: [
        { questionId: 'q1', text: null, date: null, flag: null, option: { name: 'Samedi' }, question: { title: 'Jours' } },
        { questionId: 'q1', text: null, date: null, flag: null, option: { name: 'Dimanche' }, question: { title: 'Jours' } },
        { questionId: 'q2', text: null, date: null, flag: false, option: null, question: { title: 'Jours' } },
      ],
    },
  ],
} as unknown as PersonalDataRow

/** What proves that each relation reaches the file. */
const PROOF: Record<string, string> = { user: 'zoe.compte@exemple.fr', donations: '"montantEnEuros":12.5' }

/** Fields of a model in schema.prisma, with their type. */
const schema = readFileSync(join(process.cwd(), 'prisma/schema.prisma'), 'utf8')
const fieldsOf = (model: string) =>
  [...(schema.match(new RegExp(`^model ${model} \\{$([\\s\\S]*?)^\\}`, 'm'))?.[1] ?? '').matchAll(/^ {2}(\w+)\s+(\w+)/gm)].map(([, name, type]) => ({ name, type }))
const models = new Set([...schema.matchAll(/^model (\w+) \{/gm)].map((m) => m[1]))

describe('données d’une personne : rien n’est oublié', () => {
  const fields = fieldsOf('Person')
  const relations = fields.filter((f) => models.has(f.type)).map((f) => f.name)

  it('toutes les colonnes et relations de Person dans schema.prisma sont lues', () => {
    expect(relations.length).toBeGreaterThanOrEqual(12)
    // Une nouvelle relation ? L'ajouter à PERSONAL_DATA_SELECT et à personalData(), ou à READ_APART et au service.
    expect([...Object.keys(PERSONAL_DATA_SELECT), ...READ_APART].sort()).toEqual(fields.map((f) => f.name).sort())
  })

  it.each(relations.filter((r) => !(READ_APART as readonly string[]).includes(r)))('la relation %s figure dans le fichier', (relation) => {
    expect(JSON.stringify(personalData(row, [], 'admin', { seesDonations: true, seesPastoral: true }))).toContain(PROOF[relation] ?? `M-${relation}`)
  })

  it('les dons ne sortent qu’avec le droit « Dons », sans dire s’il y en a ; chacun a toujours les siens', () => {
    expect(personalData(row, [], 'admin').dons).toBe(DONATIONS_HIDDEN)
    expect(personalData({ ...row, donations: [] }, [], 'admin').dons).toBe(DONATIONS_HIDDEN)
    expect(personalData(row, [], 'self').dons).toHaveLength(1)
  })

  it('les notes pastorales ne sortent qu’avec leur droit ; la personne sait seulement qu’il y en a', () => {
    expect(personalData(row, [], 'admin')).toMatchObject({ suiviPastoral: PASTORAL_HIDDEN })
    expect(personalData({ ...row, pastoralNotes: [] }, [], 'admin')).toMatchObject({ suiviPastoral: PASTORAL_HIDDEN })
    const own = personalData({ ...row, notes: null }, [], 'self')
    expect(own).not.toHaveProperty('suiviPastoral')
    expect(own.notesDeSuivi).toBe(NOTES_HIDDEN)
    expect(JSON.stringify(own)).not.toContain('M-pastoralNotes')
  })

  it('toutes les colonnes de la fiche figurent dans le fichier', () => {
    const file = personalData(row, [], 'admin')
    expect(file.fiche).toEqual({
      identifiant: 'p1',
      prenom: 'Zoé',
      nom: 'Exemple',
      genre: 'F',
      email: 'zoe@exemple.fr',
      telephone: '06 00 00 00 00',
      adresse: '1 rue Inventée',
      ville: 'Lyon',
      dateDeNaissance: '2026-01-02',
      statut: 'M-statusChoice',
      etiquettes: ['Accueil'],
      arriveeLe: '2026-01-02',
      ficheCreeeOuGardeeLe: '2026-01-01',
    })
    expect(file.notesDeSuivi).toBe('NOTE-PRIVEE')
    expect(file.preferencesDeService).toMatchObject({ momentsPreferes: ['matin', 'soir'] })
  })

  it('accepte une fiche sans compte, sans foyer et sans activité', () => {
    const empty = Object.fromEntries(Object.entries(row).map(([k, v]) => [k, Array.isArray(v) ? [] : v]))
    expect(personalData({ ...empty, user: null, household: null, servicePreference: null, birthdate: null, notes: null } as unknown as PersonalDataRow, [], 'admin', { seesDonations: true })).toMatchObject({ compte: null, foyer: null, preferencesDeService: null, notesDeSuivi: null, dons: [] })
  })
})

describe('données d’une personne : abonnement et journal', () => {
  it('dit si un abonnement à l’agenda existe et depuis quand, sans son adresse', () => {
    expect(personalData(row, [], 'self').abonnementAgenda).toEqual({ actif: true, creeLe: d.toISOString() })
    expect(personalData({ ...row, user: null }, [], 'self').abonnementAgenda).toEqual({ actif: false })
    expect(PERSONAL_DATA_SELECT.user.select.calendarSubscription).toEqual({ select: { createdAt: true } })
  })

  it('n’écrit d’une ligne du journal que la date, l’action et le type, même si la base renvoyait l’objet', () => {
    const line = { createdAt: d, action: 'delete', type: 'person', objectId: 'ID-AUTRUI' } as unknown as JournalRow
    const old = { createdAt: d, action: 'create', type: 'ancien-type' } as JournalRow
    expect(personalData(row, [line, old], 'admin').journalDeSesActions).toEqual([
      { date: d.toISOString(), action: 'suppression', objet: 'Fiche personne' },
      { date: d.toISOString(), action: 'création', objet: 'ancien-type' },
    ])
  })
})

describe('données d’une personne : aucun secret, aucune donnée d’autrui', () => {
  it('ne lit pas les secrets du compte en base', () => {
    for (const column of ['passwordHash', 'inviteTokenHash', 'tokenVersion']) expect(JSON.stringify(PERSONAL_DATA_SELECT)).not.toContain(column)
  })

  it.each(['admin', 'self'] as const)('n’écrit aucun secret (%s), même si la base en renvoyait', (audience) => {
    expect(JSON.stringify(personalData(row, [], audience))).not.toMatch(/SECRET|987654|hash|token/i)
  })

  it('ne nomme plus à la personne un groupe confidentiel qu’elle a quitté, mais garde ses messages', () => {
    const secret = { id: 'secret', name: 'NOM-CONFIDENTIEL', access: 'confidential' }
    const left = { ...row, messages: [{ text: 'mon texte', sentAt: d, group: secret }], meetingResponses: [{ answer: 'yes', updatedAt: d, meeting: { start: d, group: secret } }] } as unknown as PersonalDataRow
    const mine = personalData(left, [], 'self')
    expect(mine.messages).toMatchObject([{ groupe: GROUP_HIDDEN, texte: 'mon texte' }])
    expect(JSON.stringify(mine)).not.toContain('NOM-CONFIDENTIEL')
    expect(personalData(left, [], 'admin').messages[0].groupe).toBe('NOM-CONFIDENTIEL')

    const member = { ...left, memberships: [{ joinedAt: d, groupId: 'secret', group: { name: secret.name } }] }
    expect(personalData(member, [], 'self').messages[0].groupe).toBe('NOM-CONFIDENTIEL')
  })

  it('ne lit d’un groupe, d’une équipe, d’un plan ou d’un foyer que le nom et la date', () => {
    const s = PERSONAL_DATA_SELECT
    expect(s.memberships.select.group).toEqual({ select: { name: true } })
    // The id and the access only serve to hide a confidential group's name.
    for (const relation of [s.messages, s.joinRequests, s.meetingResponses.select.meeting]) expect(relation.select.group).toEqual({ select: { id: true, name: true, access: true } })
    for (const plan of [s.assignments, s.planItems]) expect(plan.select.plan).toEqual({ select: { title: true, date: true } })
    expect(s.assignments.select.team).toEqual({ select: { name: true } })
    expect(s.household.select.household).toEqual({ select: { name: true } })
    expect(s.registrations.select.event).toEqual({ select: { title: true, start: true, registrationQuestion: true } })
  })
})

describe('données d’une personne : droits', () => {
  const ADMIN: AuthUser = { id: 'admin', email: 'admin@exemple.fr', role: 'admin', personId: 'p-admin' }
  const asked: string[] = []
  let journalAsked: unknown
  let privateAsked = 0
  const db = {
    person: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        asked.push(where.id)
        return where.id === 'p1' ? row : null
      },
    },
    departmentRequest: {
      findMany: async ({ where }: { where: { authorId: string } }) => {
        expect(where.authorId).toBe(row.user!.id)
        return [{ title: 'M-departmentRequest', circuitName: 'Rencontre', eventDate: d, createdAt: d, parts: [{ departmentName: 'Salles', questions: ['Quand ?'], answers: ['Mardi'], state: 'accepted', history: [{ at: d.toISOString(), action: 'submit', text: '' }, { at: d.toISOString(), action: 'accept', text: 'Oui', by: 'ID-DECIDEUR' }] }] }]
      },
      count: async ({ where }: { where: { authorId: string } }) => {
        expect(where.authorId).toBe(row.user!.id)
        return 3
      },
    },
    privateMessage: {
      findMany: async ({ where }: { where: { senderId: string } }) => {
        expect(where.senderId).toBe('p1')
        privateAsked++
        return [{ text: 'M-privateMessage', sentAt: d, conversation: { first: { id: 'p0', firstName: 'Ana', lastName: 'Autre' }, second: { id: 'p1', firstName: 'Zoé', lastName: 'Exemple' } } }]
      },
      count: async ({ where }: { where: { senderId: unknown } }) => (where.senderId === 'p1' ? 4 : 5),
    },
    privateMessageReport: { findMany: async () => [{ createdAt: d, reason: 'M-motif' }] },
    journalEntry: {
      findMany: async ({ where, select }: { where: { authorId: string }; select: unknown }) => {
        journalAsked = { where, select }
        return [{ createdAt: d, action: 'update', type: 'song' }]
      },
    },
  }
  const prisma = { ...db, $transaction: (fn: (tx: typeof db) => unknown) => fn(db) } as unknown as PrismaService
  const controller = new PersonalDataController(new PersonalDataService(prisma))
  const can = (handler: 'forPerson' | 'mine', role: string) =>
    new RolesGuard(new Reflector()).canActivate({
      getHandler: () => PersonalDataController.prototype[handler],
      getClass: () => PersonalDataController,
      switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
    } as unknown as ExecutionContext)

  it('un membre ne peut pas demander les données par identifiant de fiche', () => {
    expect(() => can('forPerson', 'member')).toThrow(ForbiddenException)
    expect(can('forPerson', 'admin')).toBe(true)
    expect(can('mine', 'member')).toBe(true)
  })

  it('refuse un export personnel si le compte associé à la fiche a changé', async () => {
    await expect(controller.mine({ id: 'ancien', email: 'x@exemple.fr', role: 'member', personId: 'p1' })).rejects.toThrow(NotFoundException)
  })

  it('un membre reçoit les siennes, d’après sa session, sans les notes mais avec leur mention', async () => {
    const file = await controller.mine({ id: 'u1', email: 'x@exemple.fr', role: 'member', personId: 'p1' })
    expect(asked.at(-1)).toBe('p1')
    expect(file).toMatchObject({ demandesAuxDepartements: [{ titre: 'M-departmentRequest', volets: [{ historique: [{ action: 'submit' }, { action: 'accept', text: 'Oui' }] }] }] })
    // Whoever answered did it for the department.
    expect(JSON.stringify(file)).not.toContain('ID-DECIDEUR')
    expect(file.notesDeSuivi).toBe(NOTES_HIDDEN)
    expect(JSON.stringify(file)).not.toContain('NOTE-PRIVEE')
  })

  it('ne dit pas que des notes existent quand il n’y en a pas', () => {
    for (const notes of [null, '', '  ']) expect(personalData({ ...row, notes, pastoralNotes: [] }, [], 'self').notesDeSuivi).toBe(NOTES_NONE)
  })

  it('lit le journal d’après le compte de la personne, jamais l’objet modifié', async () => {
    const file = await controller.forPerson(ADMIN, 'p1')
    expect(journalAsked).toEqual({ where: { authorId: 'u1' }, select: { createdAt: true, action: true, type: true } })
    expect(file.journalDeSesActions).toEqual([{ date: d.toISOString(), action: 'modification', objet: 'Chant' }])
  })

  it('un admin sait que des demandes aux départements existent, et leur nombre, jamais leur contenu', async () => {
    const file = await controller.forPerson(ADMIN, 'p1')
    expect(file).toMatchObject({ demandesAuxDepartements: { nombre: 3, precision: expect.stringContaining('privé') } })
    expect(JSON.stringify(file)).not.toMatch(/M-departmentRequest|ID-DECIDEUR/)
  })

  it('un admin sait combien de messages privés existent, sans que leur texte soit même lu ; la personne retrouve les siens', async () => {
    privateAsked = 0
    const file = await controller.forPerson(ADMIN, 'p1')
    expect(file.messagesPrives).toEqual({ envoyes: 4, recus: 5, precision: PRIVATE_HIDDEN })
    expect(privateAsked).toBe(0)
    expect(JSON.stringify(file)).not.toMatch(/M-privateMessage|M-motif|Ana/)
    const mine = await controller.mine({ id: 'u1', email: 'x@exemple.fr', role: 'member', personId: 'p1' })
    expect(mine.messagesPrives).toMatchObject({ envoyes: [{ a: 'Ana Autre', texte: 'M-privateMessage' }], recus: 5, signalements: [{ motif: 'M-motif' }] })
  })

  it('un admin reçoit les tâches sur la personne ; elle-même sait seulement qu’il y en a', () => {
    expect(personalData(row, [], 'admin').taches).toEqual([{ titre: 'M-tasks', detail: 'DETAIL-PRIVE', dateLimite: '2026-01-02', creeeLe: d.toISOString(), faiteLe: null }])
    const mine = personalData(row, [], 'self')
    expect(mine.taches).toBe(TASKS_HIDDEN)
    expect(JSON.stringify(mine)).not.toMatch(/M-tasks|DETAIL-PRIVE/)
    expect(personalData({ ...row, tasks: [] }, [], 'self').taches).toBe(TASKS_NONE)
  })

  it.each(['admin', 'self'] as const)('les réponses aux formulaires figurent, par question (%s)', (audience) => {
    expect(personalData(row, [], audience).reponsesAuxFormulaires).toEqual([
      { formulaire: 'M-formResponses', envoyeeLe: d.toISOString(), modifieeLe: d.toISOString(), reponses: [{ question: 'Jours', reponses: ['Samedi', 'Dimanche'] }, { question: 'Jours', reponses: ['non'] }] },
    ])
  })

  it.each(['admin', 'self'] as const)('les champs personnalisés remplis figurent en clair (%s)', (audience) => {
    expect(personalData(row, [], audience).champsPersonnalises).toEqual([
      { champ: 'Métier', valeur: 'M-customValues' },
      { champ: 'Charte', valeur: '2026-01-02' },
      { champ: 'Permis', valeur: 'non' },
      { champ: 'Taille', valeur: 'M' },
      { champ: 'Langues parlées', valeur: 'Français, Créole' },
    ])
  })

  it.each(['admin', 'self'] as const)('les parcours figurent avec leurs dates, sans dire qui en est responsable (%s)', (audience) => {
    const at = d.toISOString()
    expect(personalData(row, [], audience).parcours).toEqual([
      { nom: 'M-pathwayFollowUps', etat: 'arrêté', etape: null, dansCetteEtapeDepuis: at, finiLe: at, historique: [{ date: at, etape: 'Contact' }, { date: at, etape: 'étape retirée depuis' }, { date: at, fin: 'arrêté' }] },
    ])
    expect(PERSONAL_DATA_SELECT.pathwayFollowUps.select).not.toHaveProperty('assignee')
  })

  it.each(['admin', 'self'] as const)('les rôles délégués du compte figurent par leur nom, sans identifiant (%s)', (audience) => {
    const file = personalData(row, [], audience)
    expect(file.compte).toMatchObject({ rolesDelegues: ['Responsable accueil', 'Responsable louange'] })
    expect(JSON.stringify(file)).not.toMatch(/ID-ROLE|attendance/)
    expect(PERSONAL_DATA_SELECT.user.select.accessRoles.select).toEqual({ name: true })
  })

  it('compte les tâches confiées au compte, sans dire lesquelles', () => {
    expect(PERSONAL_DATA_SELECT.user.select._count).toEqual({ select: { tasks: true, pathwayFollowUps: true } })
    expect(personalData(row, [], 'admin').compte).toMatchObject({ nombreDeTachesConfiees: 3, nombreDeSuivisConfies: 2 })
  })

  it('un admin reçoit les notes, et 404 pour une fiche inconnue', async () => {
    expect((await controller.forPerson(ADMIN, 'p1')).notesDeSuivi).toBe('NOTE-PRIVEE')
    await expect(controller.forPerson(ADMIN, 'inconnue')).rejects.toThrow(NotFoundException)
  })

  it.each(['forPerson', 'mine'] as const)('%s : réponse jamais mise en cache', (handler) => {
    expect(Reflect.getMetadata(HEADERS_METADATA, PersonalDataController.prototype[handler])).toEqual([{ name: 'cache-control', value: 'no-store' }])
  })
})
