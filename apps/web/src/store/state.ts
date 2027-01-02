import type { Allocation, BootstrapData, HistoryScope, Person, RequestDesk, RequestSettings, SongLyrics, PastoralNote, PrivateConversation, PrivateMessagePage } from '@rassemble/shared'

/** What the Messages page shows. In memory while it is open, and nowhere else. */
export interface PrivatePage {
  /** The other person of the conversation shown, if one is. */
  personId?: string
  /** Absent while they are being read for the first time. */
  conversations?: PrivateConversation[]
  /** The conversation shown, as far back as asked. */
  thread?: PrivateMessagePage
  error?: string
}

interface Status {
  privatePage?: PrivatePage
  requestDesk?: RequestDesk
  requestSettings?: RequestSettings
  requestError?: string
  requestPage?: 'settings' | 'desk'
  requestRead?: symbol
  status: 'idle' | 'loading' | 'ready' | 'error'
  /** Last error shown to the user (toast). */
  error: string | null
  /** The parts of the history that the open pages show. Absent: being read, or no page shows it. */
  history: Partial<Record<HistoryScope, 'ready' | { error: string; stale?: boolean }>>
}

/** What the API only sends to admins: empty lists for a member. */
type AdminLists = 'statuses' | 'messageCounts' | 'accounts' | 'accountRequests' | 'apiKeys' | 'households' | 'headcounts' | 'personLists' | 'tasks' | 'automations' | 'customFields' | 'customValues' | 'formCounts' | 'pathways' | 'pathwayFollowUps' | 'accessRoles'
type OptionalLists = AdminLists | 'permissions' | 'myPlaces'
export type Data = Omit<BootstrapData, OptionalLists | 'people'> & Required<Pick<BootstrapData, OptionalLists>> & {
  people: Person[]
  /** Those read by the open pages only: see `useSongLyrics`. */
  songLyrics: SongLyrics[]
  /** Read by the page or the fiche that shows them, with the right to. */
  pastoralNotes: PastoralNote[]
  /** Of the events whose whole list of sign-ups is on screen. */
  allocations: Allocation[]
}

/** What every action may read and change, whatever its domain. */
export type State = Data & Status

export const EMPTY: Data = {
  currentUserId: '',
  timeZone: 'Europe/Paris',
  organization: { name: '', city: '', email: '', phone: '', website: '', address: '', donationUrl: '', sunsetCity: '' },
  people: [],
  statuses: [],
  eventCategories: [],
  groupCategories: [],
  teams: [],
  serviceTypes: [],
  plans: [],
  openPositions: [],
  songs: [],
  songLyrics: [],
  pastoralNotes: [],
  allocations: [],
  unavailabilities: [],
  servicePreferences: [],
  checkIns: [],
  groups: [],
  groupMessages: [],
  messageCounts: [],
  groupMeetings: [],
  groupLinks: [],
  files: [],
  groupRequests: [],
  events: [],
  resources: [],
  registrations: [],
  myPlaces: [],
  donations: [],
  announcements: [],
  eventRequests: [],
  accounts: [],
  accountRequests: [],
  apiKeys: [],
  accessRoles: [],
  permissions: [],
  households: [],
  headcounts: [],
  personLists: [],
  tasks: [],
  customFields: [],
  customValues: [],
  forms: [],
  formResponses: [],
  formCounts: [],
  automations: [],
  pathways: [],
  pathwayFollowUps: [],
  publicPage: undefined,
  accountRequestSettings: undefined,
  plansSince: undefined,
  eventsSince: undefined,
  privateUnread: undefined,
  privateReports: undefined,
}
