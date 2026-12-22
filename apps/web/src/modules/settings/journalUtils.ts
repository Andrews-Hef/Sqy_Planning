import type { JournalAction, JournalEntry, JournalFilters, JournalType } from '@rassemble/shared'

export const ACTION_LABEL: Record<JournalAction, string> = {
  create: 'Création',
  update: 'Modification',
  delete: 'Suppression',
  export: 'Export',
}

const TYPE_LABEL: Record<JournalType, string> = {
  account: 'Compte',
  announcement: 'Annonce',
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
  meeting: 'Rencontre de groupe',
  message: 'Message de groupe',
  openPosition: 'Poste ouvert aux inscriptions',
  organization: 'Informations de l’église',
  person: 'Fiche personne',
  personList: 'Liste de fiches',
  plan: 'Célébration',
  planItem: 'Élément de déroulé',
  publicPage: 'Page publique',
  registration: 'Inscription',
  resource: 'Salle ou matériel',
  servicePreference: 'Préférences d’un bénévole',
  serviceType: 'Type de célébration',
  song: 'Chant',
  task: 'Tâche',
  team: 'Équipe',
  unavailability: 'Indisponibilité',
}

/** An old line may have a type that no longer exists: shown as stored. */
export const typeLabel = (type: JournalType): string => TYPE_LABEL[type] ?? type

/** Sorted by label, for the filter. */
export const TYPE_OPTIONS = (Object.entries(TYPE_LABEL) as [JournalType, string][]).sort(([, a], [, b]) => a.localeCompare(b, 'fr'))

/** `author` filter for every account that no longer exists (see JournalFilters). */
export const DELETED_AUTHORS = 'deleted'

export const authorLabel = ({ author }: Pick<JournalEntry, 'author'>) => (author ? (author.name ?? 'Compte supprimé') : 'Sans compte')

const PAGES: Partial<Record<JournalType, string>> = {
  person: '/people/',
  personList: '/people?list=',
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

/** Midnight on this device, `offset` days after `day`; undefined while the day is empty or half typed. */
function midnight(day: string, offset = 0): string | undefined {
  const date = new Date(`${day}T00:00`)
  if (Number.isNaN(date.getTime())) return undefined
  date.setDate(date.getDate() + offset)
  return date.toISOString()
}

/** Days are those of this device, like the times shown in the list. */
export function toFilters({ type, author, firstDay, lastDay }: FilterForm): JournalFilters {
  const from = midnight(firstDay)
  const to = midnight(lastDay, 1)
  return { ...(type && { type }), ...(author && { author }), ...(from && { from }), ...(to && { to }) }
}
