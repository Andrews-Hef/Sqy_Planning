/**
 * Règles du journal des modifications : quelles routes laissent une ligne, et de quel type.
 * Règles pures : l'écriture en base est dans journal.interceptor.ts.
 */
import { RequestMethod, type Type } from '@nestjs/common'
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants'
import type { AuthResponse, AuthUser, JournalAction, JournalType } from '@rassemble/shared'

/**
 * Which id a line keeps.
 * `parent`: the first one of the address, for a write that only changes a link of the parent (a member of a group).
 * `account`: the account of the person acting. Default: the object itself.
 */
interface RouteRule {
  type: JournalType
  /** Default: from the HTTP method. */
  action?: JournalAction
  target?: 'parent' | 'account'
}

/**
 * Written routes, by address without parameters ("plans/:id/items/:itemId" → "plans/items").
 * A new route is journaled even if it is missing here, with its address as type; a test then
 * fails until it has a readable type, or a reason in NOT_JOURNALED.
 */
export const JOURNALED: Record<string, RouteRule> = {
  'department-requests/settings': { type: 'requestSettings', action: 'update' },
  'access-roles': { type: 'accessRole' },
  accounts: { type: 'account' },
  // Creates the account, and the fiche when there was none. A refusal erases the request.
  'account-requests/accept': { type: 'account' },
  'account-requests/reject': { type: 'accountRequest', action: 'delete' },
  'account-requests/settings': { type: 'accountRequestSettings' },
  'accounts/access-roles': { type: 'account', action: 'update' },
  'accounts/donations': { type: 'account', action: 'update' },
  'accounts/pastoral': { type: 'account', action: 'update' },
  'accounts/link': { type: 'account', action: 'update' },
  announcements: { type: 'announcement' },
  'announcements/review': { type: 'announcement', action: 'update' },
  // The answer to a creation holds the key itself: only its id is read.
  'api-keys': { type: 'apiKey' },
  // New password, from the settings or from an invitation link.
  'auth/password': { type: 'account', action: 'update', target: 'account' },
  'auth/links': { type: 'account', action: 'update', target: 'account' },
  'calendar/subscription': { type: 'calendarSubscription', target: 'account' },
  'check-ins': { type: 'checkIn' },
  'check-ins/children': { type: 'checkIn' },
  // One code may give back several children: a single line, without an id.
  'check-ins/children/leave': { type: 'childPickup', action: 'update' },
  'check-ins/leave': { type: 'childPickup', action: 'update' },
  'check-ins/return': { type: 'childPickup', action: 'update' },
  'custom-fields': { type: 'customField' },
  'custom-fields/move': { type: 'customField', action: 'update' },
  donations: { type: 'donation' },
  events: { type: 'event' },
  'events/import': { type: 'event' },
  // Several days at once: a single line, without an id when they are created.
  'events/series': { type: 'event' },
  'event-requests': { type: 'eventRequest' },
  // Also creates the event: found from the request.
  'event-requests/accept': { type: 'eventRequest', action: 'update' },
  'event-requests/reject': { type: 'eventRequest', action: 'update' },
  forms: { type: 'form' },
  'forms/close': { type: 'formClosing', action: 'update' },
  'forms/open': { type: 'formOpening', action: 'update' },
  'events/allocations': { type: 'allocation' },
  allocations: { type: 'allocation' },
  'allocations/placements': { type: 'allocation', action: 'update', target: 'parent' },
  'allocations/auto': { type: 'allocation', action: 'update', target: 'parent' },
  'events/registrations': { type: 'registration' },
  registrations: { type: 'registration' },
  groups: { type: 'group' },
  'groups/join': { type: 'group', action: 'update', target: 'parent' },
  'groups/members': { type: 'group', action: 'update', target: 'parent' },
  'groups/requests': { type: 'group', action: 'update', target: 'parent' },
  'groups/requests/review': { type: 'group', action: 'update', target: 'parent' },
  'groups/messages': { type: 'message' },
  'groups/links': { type: 'groupLink' },
  'groups/files': { type: 'file' },
  'groups/meetings': { type: 'meeting' },
  'groups/meetings/response': { type: 'meeting', action: 'update' },
  headcounts: { type: 'headcount' },
  households: { type: 'household' },
  'households/members': { type: 'household', action: 'update', target: 'parent' },
  'open-positions': { type: 'openPosition' },
  // Answers the plan, not the new assignment: the line keeps the position taken.
  'open-positions/sign-up': { type: 'openPosition', action: 'update' },
  'list-choices': { type: 'listChoice' },
  'list-choices/move': { type: 'listChoice', action: 'update' },
  organization: { type: 'organization' },
  // Who wrote, never about whom: admins without the right read the journal.
  'pastoral-notes': { type: 'pastoralNote' },
  pathways: { type: 'pathway' },
  // Entering and leaving have their own types; the lines keep the id of the follow-up.
  'pathways/follow-ups': { type: 'pathwayEntry' },
  'pathway-follow-ups': { type: 'pathwayFollowUp' },
  'pathway-follow-ups/move': { type: 'pathwayFollowUp', action: 'update' },
  'pathway-follow-ups/end': { type: 'pathwayExit', action: 'update' },
  'pathway-follow-ups/resume': { type: 'pathwayEntry', action: 'update' },
  people: { type: 'person' },
  'people/import': { type: 'person' },
  // The kept fiche; the absorbed one leaves no line of its own.
  'people/keep': { type: 'person', action: 'update', target: 'parent' },
  'people/merge': { type: 'person', action: 'update', target: 'parent' },
  'person-lists': { type: 'personList' },
  plans: { type: 'plan' },
  'plans/items': { type: 'planItem' },
  'plans/items/move': { type: 'planItem', action: 'update' },
  'plans/items/part': { type: 'planItem', action: 'update' },
  'plans/live/start': { type: 'plan', action: 'update' },
  'plans/live/stop': { type: 'plan', action: 'update' },
  'plans/roles': { type: 'plan', action: 'update', target: 'parent' },
  'plans/assignments': { type: 'assignment' },
  // Several assignments at once: a single line, without an id.
  'plans/proposal': { type: 'assignment' },
  'plans/open-positions': { type: 'openPosition' },
  'public-page': { type: 'publicPage' },
  resources: { type: 'resource' },
  'service-preferences': { type: 'servicePreference' },
  'service-types': { type: 'serviceType' },
  'service-types/move': { type: 'serviceType', action: 'update' },
  songs: { type: 'song' },
  'songs/files': { type: 'file' },
  'songs/arrangements': { type: 'song', action: 'update', target: 'parent' },
  'songs/import': { type: 'song' },
  automations: { type: 'automation' },
  tasks: { type: 'task' },
  teams: { type: 'team' },
  unavailabilities: { type: 'unavailability' },
}

/** Requests that are not GET but leave no line, with the reason. */
export const NOT_JOURNALED: Record<string, string> = {
  // A department request is private, including its existence. Its history lives on the part itself.
  'department-requests': 'demande privée',
  'department-requests/withdraw': 'retrait d’une demande privée',
  'department-requests/parts/decision': 'échange privé avec un département',
  // Nothing of a private message, not even that one was sent. Who handled a report is kept on the report.
  'private-messages': 'message privé',
  'private-messages/read': 'lecture d’une conversation privée',
  'private-messages/block': 'blocage entre deux personnes : privé',
  'private-messages/messages': 'suppression de son propre message privé',
  'private-messages/messages/report': 'signalement d’un message privé : lu seulement dans la liste des signalements',
  'private-messages/reports/handle': 'signalement traité : la date et le nom sont gardés sur le signalement',
  'account-requests': 'demande d’une personne sans compte : elle figure dans la liste à valider',
  'accounts/view-as': 'ligne écrite par la route elle-même, avant de donner l’accès',
  'auth/login': 'connexion',
  'auth/refresh': 'connexion',
  'forms/response': 'réponse d’une personne pour elle-même : le journal ne garde pas qui a répondu, ni qui a retiré sa réponse',
  'directory/me': 'choix d’une personne pour elle-même',
  'reminders/devices': 'notifications sur un appareil, pour soi-même',
  'reminders/devices/remove': 'notifications sur un appareil, pour soi-même',
  'people/import/preview': 'lecture seule : aperçu avant import',
  'events/import/preview': 'lecture seule : aperçu avant import',
  'plans/live/move': 'chaque « Suivant » pendant le culte : le lancement et la fin suffisent',
}

/** What a line is about, in French, for the file of a person's data. Same words as the journal screen (no code is shared between the two). */
export const TYPE_LABEL: Record<JournalType, string> = {
  departmentRequest: 'Demande à un département',
  privateMessage: 'Message privé',
  requestSettings: 'Circuits de validation',
  accessRole: 'Rôle délégué',
  account: 'Compte',
  accountRequest: 'Demande de compte',
  accountRequestSettings: 'Ouverture des demandes de compte',
  allocation: 'Répartition des inscrits',
  announcement: 'Annonce',
  apiKey: 'Clé d’accès',
  assignment: 'Affectation d’un bénévole',
  calendarSubscription: 'Abonnement à l’agenda',
  checkIn: 'Présence',
  customField: 'Champ personnalisé',
  donation: 'Don',
  event: 'Événement',
  eventRequest: 'Événement proposé',
  form: 'Formulaire',
  formClosing: 'Fermeture d’un formulaire',
  formOpening: 'Ouverture d’un formulaire',
  group: 'Groupe',
  groupLink: 'Lien de groupe',
  headcount: 'Comptage des présents',
  household: 'Foyer',
  listChoice: 'Choix d’une liste déroulante',
  meeting: 'Rencontre de groupe',
  message: 'Message de groupe',
  openPosition: 'Poste ouvert aux inscriptions',
  organization: 'Informations de l’église',
  pastoralNote: 'Note de suivi pastoral',
  pathway: 'Parcours',
  pathwayEntry: 'Entrée dans un parcours',
  pathwayExit: 'Sortie d’un parcours',
  pathwayFollowUp: 'Suivi dans un parcours',
  person: 'Fiche personne',
  personList: 'Liste de fiches',
  plan: 'Culte',
  planItem: 'Élément de déroulé',
  publicPage: 'Page publique',
  registration: 'Inscription',
  resource: 'Salle ou matériel',
  servicePreference: 'Préférences d’un bénévole',
  serviceType: 'Type de culte',
  song: 'Chant',
  automation: 'Automatisation',
  childPickup: 'Sortie d’un enfant',
  file: 'Fichier',
  task: 'Tâche',
  team: 'Équipe',
  unavailability: 'Indisponibilité',
  viewAs: 'Application vue comme une autre personne',
}

/** The only reads that leave a line: an admin taking personal data out of the app. */
export const EXPORTS: Record<string, JournalType> = {
  'forms/export': 'form',
  'people/data': 'person',
  'people/export': 'person',
}

const READS = ['GET', 'HEAD', 'OPTIONS']
const ACTION_BY_METHOD: Record<string, JournalAction> = { POST: 'create', DELETE: 'delete' }

export interface Route {
  method: string
  /** As declared on the controller, without the global prefix: "plans/:id/items". */
  path: string
}

/** The address a controller method answers to, read from its decorators; null for a method that is not a route. */
export function routeOf(controller: Type, handler: object): Route | null {
  const method: RequestMethod | undefined = Reflect.getMetadata(METHOD_METADATA, handler)
  if (method === undefined) return null
  const parts = [Reflect.getMetadata(PATH_METADATA, controller), Reflect.getMetadata(PATH_METADATA, handler)]
  return { method: RequestMethod[method], path: parts.flatMap((p) => String(p).split('/')).filter(Boolean).join('/') }
}

export const routeKey = (path: string) =>
  path
    .split('/')
    .filter((part) => !part.startsWith(':'))
    .join('/')

export interface JournalLine {
  authorId: string | null
  action: JournalAction
  /** A JournalType, or the address of a route missing from JOURNALED. */
  type: string
  objectId: string | null
}

interface Outcome {
  params: Record<string, string>
  /** Only its `id` is read: the app generates the ids of what it creates. */
  body: unknown
  /** What the handler returned: only ids are read. */
  result: unknown
  user?: AuthUser
}

const field = (value: unknown, key: string): unknown => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined)
/** Ids only: anything with a space, an accent, an @… is not one, and is dropped. */
const asId = (value: unknown) => (typeof value === 'string' && /^[\w-]{1,64}$/.test(value) ? value : null)

/** The line to write for a request that succeeded, or null when it leaves none. */
export function journalLine(route: Route, { params, body, result, user }: Outcome): JournalLine | null {
  const key = routeKey(route.path)
  // Parameters named like an id only: never a token.
  const ids = [...route.path.matchAll(/:(\w*id)\b/gi)].map(([, name]) => params[name])

  if (READS.includes(route.method)) {
    const type = route.method === 'GET' ? EXPORTS[key] : undefined
    return type ? { authorId: user?.id ?? null, action: 'export', type, objectId: asId(ids.at(-1)) } : null
  }
  if (key in NOT_JOURNALED) return null

  const rule: Omit<RouteRule, 'type'> & { type: string } = JOURNALED[key] ?? { type: key }
  const action = rule.action ?? ACTION_BY_METHOD[route.method] ?? 'update'
  // An invitation link is opened without a session: the account is in the answer.
  const authorId = user?.id ?? (rule.target === 'account' ? asId((result as AuthResponse | undefined)?.user?.id) : null)

  let objectId: unknown
  if (rule.target === 'account') objectId = authorId
  else if (rule.target === 'parent') objectId = ids[0]
  else if (action === 'create') {
    // Some routes answer { account, link }, others the whole parent (a plan after adding an item).
    const created = field(field(result, rule.type), 'id') ?? field(result, 'id')
    objectId = ids.includes(created as string) ? field(body, 'id') : created
  } else objectId = ids.at(-1)

  return { authorId, action, type: rule.type, objectId: asId(objectId) }
}
