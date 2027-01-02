import type { JournalAction, JournalEntry, JournalFilters, JournalType } from '@rassemble/shared'
import { addDays, zonedInstant } from '../../lib/churchTime'

const ACTION_LABEL: Record<JournalAction, string> = {
  create: 'Création',
  update: 'Modification',
  delete: 'Suppression',
  export: 'Export',
}

const TYPE_LABEL: Record<JournalType, string> = {
  account: 'Compte',
  accountRequest: 'Demande de compte',
  accountRequestSettings: 'Ouverture des demandes de compte',
  allocation: 'Répartition des inscrits',
  departmentRequest: 'Demande à un département',
  privateMessage: 'Message privé',
  requestSettings: 'Circuits de validation',
  accessRole: 'Rôle délégué',
  announcement: 'Annonce',
  apiKey: 'Clé d’accès',
  assignment: 'Affectation d’un bénévole',
  calendarSubscription: 'Abonnement à l’agenda',
  checkIn: 'Présence',
  customField: 'Champ personnalisé',
  listChoice: 'Choix d’une liste',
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

/** « Voir comme » is kept as an export: an admin reading through someone's account. */
export const actionLabel = ({ action, type }: Pick<JournalEntry, 'action' | 'type'>) => (type === 'viewAs' ? 'Consultation' : ACTION_LABEL[action])

/** An old line may have a type that no longer exists: shown as stored. */
export const typeLabel = (type: JournalType): string => TYPE_LABEL[type] ?? type

/** Sorted by label, for the filter. */
export const TYPE_OPTIONS = (Object.entries(TYPE_LABEL) as [JournalType, string][]).sort(([, a], [, b]) => a.localeCompare(b, 'fr'))

/** `author` filter for every account that no longer exists (see JournalFilters). */
export const DELETED_AUTHORS = 'deleted'

export const authorLabel = ({ author }: Pick<JournalEntry, 'author'>) => (author ? (author.name ?? 'Compte supprimé') : 'Sans compte')

const PAGES: Partial<Record<JournalType, string>> = {
  person: '/people/',
  viewAs: '/people/',
  personList: '/people?list=',
  pathway: '/people/pathways?parcours=',
  plan: '/services/plans/',
  group: '/groups/',
  event: '/calendar/events/',
  form: '/forms/',
  formClosing: '/forms/',
  formOpening: '/forms/',
}

/** Page of the object, for the types that have one; none once it is deleted. */
export function objectPath({ type, objectId, action }: Pick<JournalEntry, 'type' | 'objectId' | 'action'>): string | undefined {
  const page = PAGES[type]
  return page && objectId && action !== 'delete' ? page + objectId : undefined
}

/** What the filter form holds: empty strings mean "all"; days are YYYY-MM-DD, both included. */
export interface FilterForm {
  type: JournalType | ''
  author: string
  firstDay: string
  lastDay: string
}

export const NO_FILTER: FilterForm = { type: '', author: '', firstDay: '', lastDay: '' }

/** Days are those of the church, like the times shown in the list. */
export function toFilters({ type, author, firstDay, lastDay }: FilterForm, timeZone: string): JournalFilters {
  const from = zonedInstant(firstDay, '00:00', timeZone)
  // Checked first: the field may be empty or half typed.
  const to = zonedInstant(lastDay, '00:00', timeZone) && zonedInstant(addDays(lastDay, 1), '00:00', timeZone)
  return { ...(type && { type }), ...(author && { author }), ...(from && { from }), ...(to && { to }) }
}
