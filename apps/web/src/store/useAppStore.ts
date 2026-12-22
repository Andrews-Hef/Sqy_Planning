import type {
  Announcement,
  Arrangement,
  AccountLink,
  Organization,
  PublicPageSettings,
  Resource,
  Role,
  ServicePreference,
  ServiceType,
  Song,
  SongImportInput,
  SongInput,
  SongImportResult,
  Task,
  Team,
  TemplateItem,
  Unavailability,
  ImportRequest,
  ImportResult,
  MergeRequest,
  Assignment,
  AssignmentStatus,
  BootstrapData,
  CalendarEvent,
  CustomFieldType,
  CustomValueInput,
  Donation,
  EventRequest,
  Form,
  FormAnswer,
  Group,
  GroupJoinRequest,
  Headcount,
  HistoryData,
  HistoryScope,
  Household,
  HouseholdMember,
  HouseholdRole,
  GroupLink,
  GroupMeeting,
  MeetingAnswer,
  OpenPosition,
  Person,
  PersonList,
  Plan,
  PlanItem,
  Pathway,
  PathwayFollowUp,
  PathwayOutcome,
} from '@rassemble/shared'
import { useMemo } from 'react'
import { create } from 'zustand'
import { api, type AnnouncementInput, type CustomFieldInput, type EventPayload, type EventRequestInput, type FormInput, type FormUpdate, type GroupLinkInput, type HeadcountValues, type MeetingInput, type NewMeetingInput, type PathwayInput, type PathwayUpdate, type PlacementInput, type RegistrationInput, type TaskInput } from '../lib/api'
import { withOneMore, withoutSettledRequests } from '../modules/groups/groupUtils'
import { withAnswer, withoutPerson } from '../modules/groups/meetingUtils'
import { withArrangements } from '../modules/services/songArrangements'
import { withValues } from '../modules/people/customFields'
import { withoutHouseholdMember } from '../modules/people/householdUtils'
import { withoutAssignee, withoutFollowed, withoutTaskPerson } from '../modules/tasks/taskUtils'
import type { Changes } from '../lib/changes'
import { byName, setDisplayZone } from '../lib/format'
import { ApiError, ConnectionError } from '../lib/http'
import { withHistory } from './history'
import { useAuthStore } from './useAuthStore'
import { useConnectionStore } from './useConnectionStore'

const uid = () => crypto.randomUUID()

type PlanInput = Pick<Plan, 'serviceTypeId' | 'title' | 'series' | 'date'>
type AssignmentInput = Pick<Assignment, 'personId' | 'teamId' | 'position'>
/** An event as the admin edits it: sign-up settings without the server's counts. */
export type EventInput = Omit<CalendarEvent, 'id' | 'registration'> & { registration?: RegistrationInput }

/** API body for an event: null clears the settings or their optional fields. */
function eventPayload(input: Partial<EventInput>): Partial<EventPayload> {
  const { registration, ...rest } = input
  if (!('registration' in input)) return rest
  return { ...rest, registration: registration ? { ...registration, capacity: registration.capacity ?? null, deadline: registration.deadline ?? null } : null }
}

/** JSON drops `undefined`: send `null` for keys explicitly cleared in a patch. */
const nullify = <T extends object>(patch: T) =>
  Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === undefined ? null : v])) as T

interface Status {
  status: 'idle' | 'loading' | 'ready' | 'error'
  /** Last error shown to the user (toast). */
  error: string | null
  /** The parts of the history that the open pages show. Absent: being read, or no page shows it. */
  history: Partial<Record<HistoryScope, 'ready' | { error: string }>>
}

/**
 * Two kinds of writes. Those behind a form return a promise: nothing changes on screen before the API has
 * accepted, and a refusal rejects, so that the form can say why and keep what was typed (see `useSave`).
 * The others (a click: delete, move, tick) are optimistic: see `sync`.
 */
interface Actions {
  /** Load (or reload) everything the user may see. */
  load: () => Promise<void>
  /** A page shows this part of the history (admin): reads it, now and with every `load`. Returns the function to close it. See `useHistory`. */
  openHistory: (scope: HistoryScope) => () => void
  /** Reads it again after a failure. */
  readHistory: (scope: HistoryScope) => Promise<void>
  clear: () => void
  dismissError: () => void

  // Church information (admin)
  updateOrganization: (patch: Partial<Organization>) => Promise<void>
  /** What is public must match what the screen says. */
  updatePublicPage: (patch: Changes<PublicPageSettings>) => Promise<void>

  // People
  /** Returns its id. `customValues`: only the custom fields that change, saved with the fiche. */
  addPerson: (input: Omit<Person, 'id'>, id: string, customValues?: CustomValueInput[]) => Promise<string>
  updatePerson: (id: string, patch: Partial<Omit<Person, 'id'>>, customValues?: CustomValueInput[]) => Promise<void>
  removePerson: (id: string) => void
  /** Not optimistic: the server revalidates the whole file, then everything is reloaded. */
  importPeople: (request: ImportRequest) => Promise<ImportResult>
  /** Not optimistic: all or nothing on the server, then everything is reloaded. */
  mergePeople: (id: string, request: MergeRequest) => Promise<void>

  // Custom fields (admin). Not optimistic: refused when the name is taken or a removed choice is still used.
  addCustomField: (input: CustomFieldInput & { type: CustomFieldType }, id: string) => Promise<void>
  updateCustomField: (id: string, input: Changes<CustomFieldInput>) => Promise<void>
  moveCustomField: (id: string, direction: -1 | 1) => Promise<void>
  /** Its values on every fiche are erased. */
  removeCustomField: (id: string) => Promise<void>

  // Households (admin). A household without members disappears; fiches are never deleted.
  addHousehold: (input: Omit<Household, 'id'>, id: string) => Promise<void>
  renameHousehold: (id: string, name: string) => Promise<void>
  removeHousehold: (id: string) => void
  addHouseholdMembers: (id: string, members: HouseholdMember[]) => void
  setHouseholdRole: (id: string, personId: string, role: HouseholdRole) => void
  removeHouseholdMember: (id: string, personId: string) => void

  // Saved lists of fiches (admin): criteria only, the server finds the people
  /** Not optimistic: refused if its group or team was deleted. Both return its id. */
  addPersonList: (input: Omit<PersonList, 'id'>, id: string) => Promise<string>
  updatePersonList: (id: string, input: Omit<PersonList, 'id'>) => Promise<string>
  removePersonList: (id: string) => void

  // Pathways (admin). Never optimistic: someone else may have moved the same person. Refused, everything is reloaded.
  addPathway: (input: PathwayInput, id: string) => Promise<void>
  updatePathway: (id: string, input: PathwayUpdate) => Promise<void>
  removePathway: (id: string, confirmedLoss?: number) => Promise<void>
  placeInPathway: (input: PlacementInput, id: string) => Promise<void>
  assignFollowUp: (id: string, assigneeId: string | null) => Promise<void>
  moveFollowUp: (id: string, fromStepId: string, stepId: string) => Promise<void>
  endFollowUp: (id: string, outcome: PathwayOutcome) => Promise<void>
  resumeFollowUp: (id: string) => Promise<void>

  // Tasks (admin)
  addTask: (input: TaskInput, id: string) => Promise<void>
  updateTask: (id: string, patch: Partial<TaskInput>) => Promise<void>
  setTaskDone: (id: string, done: boolean) => void
  removeTask: (id: string) => void

  // Forms (admin). Not optimistic: the server says when answers would be lost.
  addForm: (input: FormInput, id: string) => Promise<void>
  updateForm: (id: string, input: FormUpdate) => Promise<void>
  setFormOpen: (id: string, open: boolean) => Promise<void>
  removeForm: (id: string, confirmedLoss?: number) => Promise<void>
  // The current user's own response. Not optimistic: the form may have closed or changed.
  respondToForm: (form: Form, answers: FormAnswer[]) => Promise<void>
  withdrawFormResponse: (formId: string) => Promise<void>

  // Services: plans
  /** Returns its id. */
  addPlan: (input: PlanInput, id: string) => Promise<string>
  updatePlan: (id: string, patch: Partial<PlanInput>) => Promise<void>
  removePlan: (id: string) => void

  // Services: order of service
  addPlanItem: (planId: string, input: Omit<PlanItem, 'id'>, id: string) => Promise<void>
  updatePlanItem: (planId: string, itemId: string, patch: Partial<Omit<PlanItem, 'id'>>) => Promise<void>
  removePlanItem: (planId: string, itemId: string) => void
  movePlanItem: (planId: string, itemId: string, direction: -1 | 1) => void

  // Services: volunteers
  assign: (planId: string, input: AssignmentInput) => void
  setAssignmentStatus: (planId: string, assignmentId: string, status: AssignmentStatus) => void
  unassign: (planId: string, assignmentId: string) => void
  /** Schedules the lines kept from a proposal. Not optimistic: the server checks them again, all or nothing. */
  acceptProposal: (planId: string, lines: AssignmentInput[]) => Promise<void>

  // Services: open positions (admins open and close, members sign themselves up)
  openPosition: (input: Omit<OpenPosition, 'id'>) => void
  setOpenSeats: (id: string, seats: number) => void
  closePosition: (id: string) => void
  /** The current user takes a seat (confirmed at once, replacing an earlier refusal on this plan). */
  signUp: (openPositionId: string) => void

  // Services: setup (admin)
  addServiceType: (input: Omit<ServiceType, 'id'>, teamIds: string[], id: string) => Promise<void>
  updateServiceType: (id: string, patch: Changes<Omit<ServiceType, 'id'>>, teamIds?: string[]) => Promise<void>
  /** Not optimistic: refused while the type still has plans. */
  removeServiceType: (id: string) => Promise<void>
  /** Save a plan's order of service as its type's template. */
  saveTemplate: (serviceTypeId: string, items: TemplateItem[]) => Promise<void>
  addTeam: (input: Omit<Team, 'id'>, id: string) => Promise<void>
  updateTeam: (id: string, input: Omit<Team, 'id'>) => Promise<void>
  removeTeam: (id: string) => void

  // Services: songs (admin)
  /** Songs and arrangements are saved before the form closes: it shows the server's refusal and keeps the text. */
  addSong: (input: SongInput, id: string) => Promise<void>
  updateSong: (id: string, patch: Changes<SongInput>) => Promise<void>
  removeSong: (id: string) => void
  /** Not optimistic: all or nothing on the server, then everything is reloaded. */
  importSongs: (songs: SongImportInput[]) => Promise<SongImportResult>
  /** Returns its id. */
  addArrangement: (songId: string, input: Omit<Arrangement, 'id'>, id: string) => Promise<string>
  updateArrangement: (songId: string, id: string, patch: Changes<Omit<Arrangement, 'id'>>) => Promise<void>
  setDefaultArrangement: (songId: string, id: string) => void
  removeArrangement: (songId: string, id: string) => void

  // Unavailabilities (members: their own)
  addUnavailability: (input: Omit<Unavailability, 'id'>, id: string) => Promise<void>
  removeUnavailability: (id: string) => void
  /** Replaces a volunteer's preferences (members: their own). */
  saveServicePreference: (preference: ServicePreference) => Promise<void>

  // Groups
  /** Returns its id. */
  addGroup: (input: Omit<Group, 'id' | 'memberIds'>, id: string) => Promise<string>
  updateGroup: (id: string, patch: Partial<Omit<Group, 'id' | 'memberIds'>>) => Promise<void>
  removeGroup: (id: string) => void
  addGroupMembers: (groupId: string, personIds: string[]) => void
  /** The current user joins an open group. */
  joinGroup: (groupId: string) => void
  removeGroupMember: (groupId: string, personId: string) => void
  sendGroupMessage: (groupId: string, text: string, id: string) => Promise<void>
  /** The current user asks to join; replaces an earlier refusal. */
  requestToJoin: (groupId: string, message: string, id: string) => Promise<void>
  /** The author takes back their request. */
  withdrawJoinRequest: (request: GroupJoinRequest) => void
  /** The group's leader or an admin answers; accepting adds the person. */
  reviewJoinRequest: (request: GroupJoinRequest, status: 'accepted' | 'rejected') => void

  // Group meetings: the group's leader and admins manage them, each member answers for themself
  /** Not optimistic: the server computes the dates of the series. */
  addGroupMeetings: (groupId: string, input: NewMeetingInput, id: string) => Promise<void>
  /** Not optimistic: the server checks the new time. */
  updateGroupMeeting: (meeting: GroupMeeting, patch: MeetingInput) => Promise<void>
  cancelGroupMeeting: (meeting: GroupMeeting, cancelled: boolean) => void
  removeGroupMeeting: (meeting: GroupMeeting) => void
  answerGroupMeeting: (meeting: GroupMeeting, answer: MeetingAnswer) => void

  // Links of a group, managed by its leader and admins
  /** Not optimistic: the server checks the address and the number of links. */
  addGroupLink: (groupId: string, input: GroupLinkInput, id: string) => Promise<void>
  updateGroupLink: (link: GroupLink, input: GroupLinkInput) => Promise<void>
  removeGroupLink: (link: GroupLink) => void

  // Calendar & check-ins
  addEvent: (input: EventInput, id: string) => Promise<void>
  /** Pass `registration: undefined` explicitly to close sign-ups. */
  updateEvent: (id: string, patch: Partial<EventInput>) => Promise<void>
  removeEvent: (id: string) => void

  // Rooms and equipment (admin)
  addResource: (input: Omit<Resource, 'id'>, id: string) => Promise<void>
  updateResource: (id: string, patch: Partial<Omit<Resource, 'id'>>) => Promise<void>
  removeResource: (id: string) => void

  // Event sign-ups: members for themselves, admins for anyone
  register: (eventId: string, input: { seats: number; answer: string; personId?: string }, id: string) => Promise<void>
  cancelRegistration: (id: string) => void
  checkIn: (input: { personId: string; eventId: string; eventName: string; date: string }) => void
  undoCheckIn: (checkInId: string) => void

  // Headcounts, without names (admin)
  /** Not optimistic: refused when someone else has just counted the same event. */
  addHeadcount: (input: Omit<Headcount, 'id'>, id: string) => Promise<void>
  updateHeadcount: (id: string, values: HeadcountValues) => Promise<void>
  removeHeadcount: (id: string) => void

  // Giving
  addDonation: (input: Omit<Donation, 'id'>) => string

  // Announcements: members propose and manage their pending requests; admins review
  /** Sends a request (pending), signed by the current user. */
  proposeAnnouncement: (input: AnnouncementInput, id: string) => Promise<void>
  /** Admin: creates an announcement already accepted. */
  addAnnouncement: (input: AnnouncementInput, id: string) => Promise<void>
  updateAnnouncement: (id: string, patch: Partial<AnnouncementInput>) => Promise<void>
  acceptAnnouncement: (id: string) => void
  rejectAnnouncement: (id: string, reason: string) => Promise<void>
  removeAnnouncement: (id: string) => void

  // Events proposed by members
  /** Not optimistic: refused when too many requests are already waiting. */
  proposeEvent: (input: EventRequestInput, id: string) => Promise<void>
  /** Admin. Not optimistic: a room may be taken, and the request then stays pending. */
  acceptEventRequest: (requestId: string, event: EventInput, id: string) => Promise<void>
  rejectEventRequest: (id: string, reason: string) => Promise<void>
  removeEventRequest: (id: string) => void

  // Accounts (admin). Not optimistic: the server creates the one-time link.
  createAccount: (input: { personId: string; email: string; role: Role }) => Promise<AccountLink>
  updateAccount: (id: string, patch: { email?: string; role?: Role }) => Promise<void>
  newAccountLink: (id: string) => Promise<AccountLink>
  removeAccount: (id: string) => Promise<void>
}

/** What the API only sends to admins: empty lists for a member. */
type AdminLists = 'messageCounts' | 'accounts' | 'households' | 'headcounts' | 'personLists' | 'tasks' | 'customFields' | 'customValues' | 'formCounts' | 'pathways' | 'pathwayFollowUps'
type Data = Omit<BootstrapData, AdminLists | 'people'> & Required<Pick<BootstrapData, AdminLists>> & { people: Person[] }

export type AppState = Data & Status & Actions

const EMPTY: Data = {
  currentUserId: '',
  timeZone: 'Europe/Paris',
  organization: { name: '', city: '', email: '', phone: '', website: '', address: '', donationUrl: '' },
  people: [],
  teams: [],
  serviceTypes: [],
  plans: [],
  openPositions: [],
  songs: [],
  unavailabilities: [],
  servicePreferences: [],
  checkIns: [],
  groups: [],
  groupMessages: [],
  messageCounts: [],
  groupMeetings: [],
  groupLinks: [],
  groupRequests: [],
  events: [],
  resources: [],
  registrations: [],
  donations: [],
  announcements: [],
  eventRequests: [],
  accounts: [],
  households: [],
  headcounts: [],
  personLists: [],
  tasks: [],
  customFields: [],
  customValues: [],
  forms: [],
  formResponses: [],
  formCounts: [],
  pathways: [],
  pathwayFollowUps: [],
  publicPage: undefined,
}

const byDate = (a: Plan, b: Plan) => a.date.localeCompare(b.date)
const byStart = (a: CalendarEvent, b: CalendarEvent) => a.start.localeCompare(b.start)

/** A member receives nothing of the others' fiches but their names. */
const NO_CONTACT = { email: '', phone: '', address: '', city: '' }

/** A copy of the list with this item added or replaced: a realtime reload may have brought it already. */
const put = <T extends { id: string }>(list: T[], item: T): T[] => (list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item])

/** The teams once exactly `teamIds` serve on this type. */
const servingOn = (teams: Team[], typeId: string, teamIds: string[]): Team[] =>
  teams.map((t) => {
    const others = t.serviceTypeIds.filter((x) => x !== typeId)
    return { ...t, serviceTypeIds: teamIds.includes(t.id) ? [...others, typeId] : others }
  })

export const useAppStore = create<AppState>()((set, get) => {
  /** Apply `fn` to a single plan, leaving the others untouched. */
  const patchPlan = (planId: string, fn: (plan: Plan) => Plan) => set((s) => ({ plans: s.plans.map((p) => (p.id === planId ? fn(p) : p)) }))
  const replacePlan = (plan: Plan) => set((s) => ({ plans: s.plans.map((p) => (p.id === plan.id ? plan : p)).sort(byDate) }))
  const patchArrangements = (songId: string, fn: (arrangements: Arrangement[]) => Arrangement[]) =>
    set((s) => ({ songs: s.songs.map((x) => (x.id === songId ? withArrangements(x, fn(x.arrangements)) : x)) }))
  const replaceSong = (song: Song) => set((s) => ({ songs: s.songs.map((x) => (x.id === song.id ? song : x)) }))
  /** Added or changed, in the order of titles. */
  const putSong = (song: Song) => set((s) => ({ songs: [...s.songs.filter((x) => x.id !== song.id), song].sort((a, b) => a.title.localeCompare(b.title, 'fr')) }))
  /** The store may have reloaded it already. */
  const putAnnouncement = (a: Announcement) => set((s) => ({ announcements: [...s.announcements.filter((x) => x.id !== a.id), a] }))
  const replaceAnnouncement = (a: Announcement) => set((s) => ({ announcements: s.announcements.map((x) => (x.id === a.id ? a : x)) }))
  const replaceEventRequest = (r: EventRequest) => set((s) => ({ eventRequests: s.eventRequests.map((x) => (x.id === r.id ? r : x)) }))
  const replaceHousehold = (household: Household) => set((s) => ({ households: s.households.map((h) => (h.id === household.id ? household : h)) }))
  const replaceTask = (task: Task) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === task.id ? task : t)) }))
  const putPersonList = (list: PersonList) => {
    set((s) => ({ personLists: put(s.personLists, list).sort(byName) }))
    return list.id
  }
  /** The latest first. */
  const putForm = (form: Form) => set((s) => ({ forms: put(s.forms, form).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }))
  const putPathway = (pathway: Pathway) => set((s) => ({ pathways: put(s.pathways, pathway).sort(byName) }))
  const putFollowUp = (f: PathwayFollowUp) => set((s) => ({ pathwayFollowUps: put(s.pathwayFollowUps, f) }))
  /** Writes what someone else may have changed meanwhile (a form being answered, a pathway). Refused: show it as it is now. */
  const answering = async <T>(request: Promise<T>): Promise<T> => {
    try {
      return await request
    } catch (err) {
      if (err instanceof ApiError) await get().load()
      throw err
    }
  }
  const replaceGroup = (group: Group) =>
    set((s) => ({ groups: s.groups.map((g) => (g.id === group.id ? group : g)), groupRequests: withoutSettledRequests(s.groupRequests, group) }))
  const dropRequest = (id: string) => set((s) => ({ groupRequests: s.groupRequests.filter((r) => r.id !== id) }))
  const replaceMeeting = (m: GroupMeeting) => set((s) => ({ groupMeetings: s.groupMeetings.map((x) => (x.id === m.id ? m : x)) }))

  /**
   * The local state is already updated (optimistic). Send the change; adopt the
   * server's version when it returns one; on failure, tell the user and resync.
   */
  const sync = <T>(request: Promise<T>, reconcile?: (result: T) => void) => {
    request.then(
      (result) => reconcile?.(result),
      (err: Error) => {
        const lost = err instanceof ConnectionError
        set({ error: lost ? 'Connexion interrompue : la modification n’est peut-être pas enregistrée.' : err.message || 'La modification n’a pas pu être enregistrée.' })
        void get().load()
      },
    )
  }

  /** What the open pages show, one entry per page. */
  let opened: HistoryScope[] = []
  /** Number of `load` started: each one reads the history of the open pages again. */
  let loads = 0

  return {
    ...EMPTY,
    status: 'idle',
    error: null,
    history: {},

    load: async () => {
      const userId = useAuthStore.getState().session?.user.id
      // Signed out, or someone else signed in, since the request left.
      const outdated = () => useAuthStore.getState().session?.user.id !== userId
      // Automatic retries keep the current screen instead of blinking.
      if (get().status !== 'ready' && !useConnectionStore.getState().interrupted) set({ status: 'loading' })
      loads++
      try {
        const data = await api.bootstrap()
        const read = new Map<HistoryScope, Partial<HistoryData>>()
        // Again for the pages opened meanwhile: nothing they show may be missing from what is set below.
        for (let left = opened; left.length > 0; left = opened.filter((x) => !read.has(x))) {
          await Promise.all(left.map(async (scope) => read.set(scope, await api.history(scope))))
        }
        if (outdated()) return
        setDisplayZone(data.timeZone)
        // The first load has just succeeded: forget why the previous attempts failed.
        set({ ...data, ...withHistory(data, [...read.values()]), history: Object.fromEntries(opened.map((x) => [x, 'ready'])), messageCounts: data.messageCounts ?? [], people: data.people.map((p) => ({ ...NO_CONTACT, ...p })), accounts: data.accounts ?? [], households: data.households ?? [], headcounts: data.headcounts ?? [], personLists: data.personLists ?? [], tasks: data.tasks ?? [], customFields: data.customFields ?? [], customValues: data.customValues ?? [], formCounts: data.formCounts ?? [], pathways: data.pathways ?? [], pathwayFollowUps: data.pathwayFollowUps ?? [], status: 'ready', ...(get().status !== 'ready' && { error: null }) })
      } catch (err) {
        if (outdated()) return
        // The pages still waiting for their history say why; the others keep what they show.
        set((s) => ({ history: Object.fromEntries(opened.map((x) => [x, s.history[x] ?? { error: (err as Error).message }])) }))
        if (get().status !== 'ready') set({ status: 'error', error: (err as Error).message })
        // An interruption has its own notice (DataGate) and the reload is automatic.
        else if (!(err instanceof ConnectionError)) set({ error: (err as Error).message })
      }
    },
    openHistory: (scope) => {
      opened = [...opened, scope]
      void get().readHistory(scope)
      return () => {
        opened = opened.toSpliced(opened.indexOf(scope), 1)
        if (!opened.includes(scope)) set((s) => ({ history: { ...s.history, [scope]: undefined } }))
      }
    },
    readHistory: async (scope) => {
      const before = loads
      // A `load` started since reads it too, and more recently; a closed page no longer needs it.
      const outdated = () => loads !== before || !opened.includes(scope)
      set((s) => ({ history: { ...s.history, [scope]: undefined } }))
      try {
        const part = await api.history(scope)
        if (!outdated()) set((s) => ({ ...withHistory(s, [part]), history: { ...s.history, [scope]: 'ready' } }))
      } catch (err) {
        if (!outdated()) set((s) => ({ history: { ...s.history, [scope]: { error: (err as Error).message } } }))
      }
    },
    clear: () => set({ ...EMPTY, status: 'idle', error: null, history: {} }),
    dismissError: () => set({ error: null }),

    // ── Church information ──
    updateOrganization: async (patch) => {
      const organization = await api.organization.update(patch)
      set({ organization })
    },
    updatePublicPage: async (patch) => {
      const publicPage = await api.publicPage.update(patch)
      set({ publicPage })
    },

    // ── People ──
    addPerson: async (input, id, customValues = []) => {
      const person = await api.people.create({ ...input, id, customValues })
      set((s) => ({ people: put(s.people, person), customValues: withValues(s.customValues, person.id, customValues) }))
      return person.id
    },
    updatePerson: async (id, patch, customValues = []) => {
      const person = await api.people.update(id, { ...nullify(patch), customValues })
      set((s) => ({ people: put(s.people, person), customValues: withValues(s.customValues, id, customValues) }))
    },
    removePerson: (id) => {
      set((s) => ({
        people: s.people.filter((p) => p.id !== id),
        checkIns: s.checkIns.filter((c) => c.personId !== id),
        registrations: s.registrations.filter((r) => r.personId !== id),
        groups: s.groups.map((g) => ({ ...g, memberIds: g.memberIds.filter((m) => m !== id), leaderId: g.leaderId === id ? undefined : g.leaderId })),
        groupMessages: s.groupMessages.filter((m) => m.personId !== id),
        groupMeetings: s.groupMeetings.map((m) => withoutPerson(m, id)),
        groupRequests: s.groupRequests.filter((r) => r.personId !== id),
        donations: s.donations.map((d) => (d.personId === id ? { ...d, personId: undefined } : d)),
        accounts: s.accounts.filter((a) => a.personId !== id),
        households: withoutHouseholdMember(s.households, id),
        tasks: withoutTaskPerson(s.tasks, id, s.accounts),
        pathwayFollowUps: withoutFollowed(s.pathwayFollowUps, id, s.accounts),
        customValues: s.customValues.filter((v) => v.personId !== id),
        unavailabilities: s.unavailabilities.filter((u) => u.personId !== id),
        servicePreferences: s.servicePreferences.filter((p) => p.personId !== id),
        teams: s.teams.map((t) => (t.leaderId === id ? { ...t, leaderId: undefined } : t)),
        plans: s.plans.map((plan) => ({
          ...plan,
          assignments: plan.assignments.filter((a) => a.personId !== id),
          items: plan.items.map((it) => (it.personId === id ? { ...it, personId: undefined } : it)),
        })),
      }))
      // Freed seats may confirm people on the waiting lists: reload to see it.
      sync(api.people.remove(id), () => void get().load())
    },
    importPeople: async (request) => {
      const result = await api.people.import(request)
      await get().load()
      return result
    },
    mergePeople: async (id, request) => {
      await api.people.merge(id, request)
      await get().load()
    },

    // ── Custom fields ──
    addCustomField: async (input, id) => {
      const field = await api.customFields.create({ ...input, id })
      set((s) => ({ customFields: [...s.customFields.filter((f) => f.id !== field.id), field] }))
    },
    updateCustomField: async (id, input) => {
      const field = await api.customFields.update(id, input)
      set((s) => ({ customFields: s.customFields.map((f) => (f.id === id ? field : f)) }))
    },
    moveCustomField: async (id, direction) => {
      const customFields = await api.customFields.move(id, direction)
      set({ customFields })
    },
    removeCustomField: async (id) => {
      await api.customFields.remove(id)
      set((s) => ({ customFields: s.customFields.filter((f) => f.id !== id), customValues: s.customValues.filter((v) => v.fieldId !== id) }))
    },

    // ── Saved lists ──
    addPersonList: async (input, id) => putPersonList(await api.personLists.create({ ...input, id })),
    updatePersonList: async (id, input) => putPersonList(await api.personLists.update({ ...input, id })),
    removePersonList: (id) => {
      set((s) => ({ personLists: s.personLists.filter((l) => l.id !== id) }))
      sync(api.personLists.remove(id))
    },

    // ── Tasks ──
    addTask: async (input, id) => {
      const task = await api.tasks.create({ ...input, id })
      set((s) => ({ tasks: put(s.tasks, task) }))
    },
    updateTask: async (id, patch) => {
      replaceTask(await api.tasks.update(id, nullify(patch)))
    },
    setTaskDone: (id, done) => {
      set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, doneAt: done ? new Date().toISOString() : undefined } : t)) }))
      sync(api.tasks.update(id, { done }), replaceTask)
    },
    removeTask: (id) => {
      set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) }))
      sync(api.tasks.remove(id))
    },

    // ── Pathways ──
    addPathway: async (input, id) => putPathway(await answering(api.pathways.create({ ...input, id }))),
    updatePathway: async (id, input) => {
      putPathway(await answering(api.pathways.update(id, input)))
      // The people of a removed step are now in another one.
      if (input.removedSteps.length) await get().load()
    },
    removePathway: async (id, confirmedLoss) => {
      await answering(api.pathways.remove(id, confirmedLoss))
      set((s) => ({ pathways: s.pathways.filter((p) => p.id !== id), pathwayFollowUps: s.pathwayFollowUps.filter((f) => f.pathwayId !== id) }))
    },
    placeInPathway: async (input, id) => putFollowUp(await answering(api.pathways.place({ ...input, id }))),
    assignFollowUp: async (id, assigneeId) => putFollowUp(await answering(api.pathwayFollowUps.assign(id, assigneeId))),
    moveFollowUp: async (id, fromStepId, stepId) => putFollowUp(await answering(api.pathwayFollowUps.move(id, fromStepId, stepId))),
    endFollowUp: async (id, outcome) => putFollowUp(await answering(api.pathwayFollowUps.end(id, outcome))),
    resumeFollowUp: async (id) => putFollowUp(await answering(api.pathwayFollowUps.resume(id))),

    // ── Forms ──
    addForm: async (input, id) => putForm(await api.forms.create({ ...input, id })),
    updateForm: async (id, input) => {
      putForm(await api.forms.update(id, input))
      // Answers may have been erased, the admin's own included.
      if (input.confirmedLoss) await get().load()
    },
    setFormOpen: async (id, open) => putForm(await (open ? api.forms.open(id) : api.forms.close(id))),
    removeForm: async (id, confirmedLoss) => {
      await api.forms.remove(id, confirmedLoss)
      set((s) => ({ forms: s.forms.filter((f) => f.id !== id), formResponses: s.formResponses.filter((r) => r.formId !== id), formCounts: s.formCounts.filter((c) => c.formId !== id) }))
    },
    respondToForm: async (form, answers) => {
      const response = await answering(api.forms.respond(form.id, form.revision, answers))
      set((s) => ({ formResponses: [...s.formResponses.filter((r) => r.formId !== form.id), response] }))
      // An admin also sees the counts.
      void get().load()
    },
    withdrawFormResponse: async (formId) => {
      await answering(api.forms.withdraw(formId))
      set((s) => ({ formResponses: s.formResponses.filter((r) => r.formId !== formId) }))
      void get().load()
    },

    // ── Households ──
    addHousehold: async (input, id) => {
      const household = await api.households.create({ ...input, id })
      set((s) => ({ households: put(s.households, household) }))
    },
    renameHousehold: async (id, name) => {
      replaceHousehold(await api.households.rename(id, name))
    },
    removeHousehold: (id) => {
      set((s) => ({ households: s.households.filter((h) => h.id !== id) }))
      sync(api.households.remove(id))
    },
    addHouseholdMembers: (id, members) => {
      set((s) => ({ households: s.households.map((h) => (h.id === id ? { ...h, members: [...h.members, ...members] } : h)) }))
      sync(api.households.addMembers(id, members), replaceHousehold)
    },
    setHouseholdRole: (id, personId, role) => {
      set((s) => ({
        households: s.households.map((h) => (h.id === id ? { ...h, members: h.members.map((m) => (m.personId === personId ? { ...m, role } : m)) } : h)),
      }))
      sync(api.households.setRole(id, personId, role), replaceHousehold)
    },
    removeHouseholdMember: (id, personId) => {
      set((s) => ({ households: withoutHouseholdMember(s.households, personId) }))
      sync(api.households.removeMember(id, personId))
    },

    // ── Plans ── (the server fills the order of service from its template)
    addPlan: async (input, id) => {
      const plan = await api.plans.create({ ...input, id })
      set((s) => ({ plans: put(s.plans, plan).sort(byDate) }))
      return plan.id
    },
    updatePlan: async (id, patch) => {
      replacePlan(await api.plans.update(id, nullify(patch)))
    },
    removePlan: (id) => {
      set((s) => ({ plans: s.plans.filter((p) => p.id !== id), openPositions: s.openPositions.filter((o) => o.planId !== id), headcounts: s.headcounts.filter((h) => h.planId !== id) }))
      sync(api.plans.remove(id))
    },

    addPlanItem: async (planId, input, id) => {
      replacePlan(await api.plans.addItem(planId, { ...input, id }))
    },
    updatePlanItem: async (planId, itemId, patch) => {
      replacePlan(await api.plans.updateItem(planId, itemId, nullify(patch)))
    },
    removePlanItem: (planId, itemId) => {
      patchPlan(planId, (p) => ({ ...p, items: p.items.filter((it) => it.id !== itemId) }))
      sync(api.plans.removeItem(planId, itemId), replacePlan)
    },
    movePlanItem: (planId, itemId, direction) => {
      patchPlan(planId, (p) => {
        const from = p.items.findIndex((it) => it.id === itemId)
        const to = from + direction
        if (from < 0 || to < 0 || to >= p.items.length) return p
        const items = [...p.items]
        ;[items[from], items[to]] = [items[to], items[from]]
        return { ...p, items }
      })
      sync(api.plans.moveItem(planId, itemId, direction), replacePlan)
    },

    assign: (planId, input) => {
      const id = uid()
      patchPlan(planId, (p) => ({ ...p, assignments: [...p.assignments, { ...input, id, status: 'pending' }] }))
      sync(api.plans.assign(planId, { ...input, id }), replacePlan)
    },
    setAssignmentStatus: (planId, assignmentId, status) => {
      patchPlan(planId, (p) => ({ ...p, assignments: p.assignments.map((a) => (a.id === assignmentId ? { ...a, status } : a)) }))
      sync(api.plans.setStatus(planId, assignmentId, status), replacePlan)
    },
    unassign: (planId, assignmentId) => {
      patchPlan(planId, (p) => ({ ...p, assignments: p.assignments.filter((a) => a.id !== assignmentId) }))
      sync(api.plans.unassign(planId, assignmentId), replacePlan)
    },
    acceptProposal: async (planId, lines) => {
      replacePlan(await api.proposals.accept(planId, lines.map(({ personId, teamId, position }) => ({ personId, teamId, position }))))
    },

    // ── Open positions ──
    openPosition: (input) => {
      const open = { ...input, id: uid() }
      set((s) => ({ openPositions: [...s.openPositions, open] }))
      sync(api.openPositions.create(open))
    },
    setOpenSeats: (id, seats) => {
      set((s) => ({ openPositions: s.openPositions.map((o) => (o.id === id ? { ...o, seats } : o)) }))
      sync(api.openPositions.setSeats(id, seats))
    },
    closePosition: (id) => {
      set((s) => ({ openPositions: s.openPositions.filter((o) => o.id !== id) }))
      sync(api.openPositions.remove(id))
    },
    signUp: (openPositionId) => {
      const { openPositions, plans, currentUserId: personId } = get()
      const open = openPositions.find((o) => o.id === openPositionId)
      if (!open) return
      const { planId, teamId, position } = open
      const id = plans.find((p) => p.id === planId)?.assignments.find((a) => a.personId === personId)?.id ?? uid()
      patchPlan(planId, (p) => ({
        ...p,
        assignments: [...p.assignments.filter((a) => a.id !== id), { id, personId, teamId, position, status: 'confirmed' }],
      }))
      sync(api.openPositions.signUp(openPositionId, id), (plan) => {
        replacePlan(plan)
        // A member only holds the songs of the plans they serve on: get those of this one.
        void get().load()
      })
    },

    // ── Services setup ──
    addServiceType: async (input, teamIds, id) => {
      const type = await api.serviceTypes.create({ ...input, id, teamIds })
      set((s) => ({ serviceTypes: put(s.serviceTypes, type), teams: servingOn(s.teams, type.id, teamIds) }))
    },
    updateServiceType: async (id, patch, teamIds) => {
      const type = await api.serviceTypes.update(id, { ...patch, ...(teamIds && { teamIds }) })
      set((s) => ({ serviceTypes: put(s.serviceTypes, type), ...(teamIds && { teams: servingOn(s.teams, id, teamIds) }) }))
    },
    removeServiceType: async (id) => {
      await api.serviceTypes.remove(id)
      set((s) => ({
        serviceTypes: s.serviceTypes.filter((t) => t.id !== id),
        teams: s.teams.map((t) => ({ ...t, serviceTypeIds: t.serviceTypeIds.filter((x) => x !== id) })),
        servicePreferences: s.servicePreferences.map((p) => ({ ...p, serviceTypeIds: p.serviceTypeIds.filter((x) => x !== id) })),
      }))
    },
    saveTemplate: (serviceTypeId, items) => get().updateServiceType(serviceTypeId, { template: items }),
    addTeam: async (input, id) => {
      const team = await api.teams.create({ ...input, id })
      set((s) => ({ teams: put(s.teams, team) }))
    },
    updateTeam: async (id, { leaderId, ...rest }) => {
      const team = await api.teams.update(id, { ...rest, leaderId: leaderId ?? null })
      set((s) => ({ teams: put(s.teams, team) }))
    },
    removeTeam: (id) => {
      // Its assignments are deleted with it (server cascade).
      set((s) => ({
        teams: s.teams.filter((t) => t.id !== id),
        plans: s.plans.map((p) => ({ ...p, assignments: p.assignments.filter((a) => a.teamId !== id) })),
        openPositions: s.openPositions.filter((o) => o.teamId !== id),
      }))
      sync(api.teams.remove(id))
    },

    // ── Songs ──
    addSong: async (input, id) => {
      putSong(await api.songs.create({ ...input, id }))
    },
    updateSong: async (id, patch) => {
      putSong(await api.songs.update(id, patch))
    },
    removeSong: (id) => {
      set((s) => ({
        songs: s.songs.filter((x) => x.id !== id),
        plans: s.plans.map((p) => ({ ...p, items: p.items.map((it) => (it.songId === id ? { ...it, songId: undefined, arrangementId: undefined } : it)) })),
      }))
      sync(api.songs.remove(id))
    },
    importSongs: async (songs) => {
      try {
        return await api.songs.import(songs)
      } finally {
        // Also after a refusal: another admin may have just added the same song.
        await get().load()
      }
    },
    addArrangement: async (songId, input, id) => {
      replaceSong(await api.arrangements.create(songId, { ...input, id }))
      return id
    },
    updateArrangement: async (songId, id, patch) => {
      replaceSong(await api.arrangements.update(songId, id, nullify(patch)))
    },
    setDefaultArrangement: (songId, id) => {
      patchArrangements(songId, (list) => [...list].sort((a, b) => Number(b.id === id) - Number(a.id === id)))
      sync(api.arrangements.update(songId, id, { isDefault: true }), replaceSong)
    },
    removeArrangement: (songId, id) => {
      patchArrangements(songId, (list) => list.filter((a) => a.id !== id))
      // The server also writes the key in the plans that used it.
      sync(api.arrangements.remove(songId, id), () => void get().load())
    },

    // ── Unavailabilities ──
    addUnavailability: async (input, id) => {
      const added = await api.unavailabilities.create({ ...input, id })
      set((s) => ({ unavailabilities: put(s.unavailabilities, added).sort((a, b) => a.startDate.localeCompare(b.startDate)) }))
    },
    removeUnavailability: (id) => {
      set((s) => ({ unavailabilities: s.unavailabilities.filter((u) => u.id !== id) }))
      sync(api.unavailabilities.remove(id))
    },
    saveServicePreference: async (preference) => {
      const saved = await api.servicePreferences.save(preference)
      set((s) => ({ servicePreferences: [...s.servicePreferences.filter((p) => p.personId !== saved.personId), saved] }))
    },

    // ── Groups ──
    addGroup: async (input, id) => {
      const group = await api.groups.create({ ...input, id })
      set((s) => ({ groups: put(s.groups, group) }))
      return group.id
    },
    updateGroup: async (id, patch) => {
      replaceGroup(await api.groups.update(id, nullify(patch)))
    },
    removeGroup: (id) => {
      set((s) => ({
        groups: s.groups.filter((g) => g.id !== id),
        groupMessages: s.groupMessages.filter((m) => m.groupId !== id),
        groupMeetings: s.groupMeetings.filter((m) => m.groupId !== id),
        groupLinks: s.groupLinks.filter((l) => l.groupId !== id),
        groupRequests: s.groupRequests.filter((r) => r.groupId !== id),
      }))
      sync(api.groups.remove(id))
    },
    addGroupMembers: (groupId, personIds) => {
      set((s) => ({ groups: s.groups.map((g) => (g.id === groupId ? { ...g, memberIds: [...new Set([...g.memberIds, ...personIds])] } : g)) }))
      sync(api.groups.addMembers(groupId, personIds), replaceGroup)
    },
    joinGroup: (groupId) => {
      const me = get().currentUserId
      set((s) => ({ groups: s.groups.map((g) => (g.id === groupId ? { ...g, memberIds: [...new Set([...g.memberIds, me])] } : g)) }))
      // Joining reveals the group's chat: reload to get its messages.
      sync(api.groups.join(groupId), () => void get().load())
    },
    removeGroupMember: (groupId, personId) => {
      set((s) => ({
        groups: s.groups.map((g) =>
          g.id === groupId ? { ...g, memberIds: g.memberIds.filter((m) => m !== personId), leaderId: g.leaderId === personId ? undefined : g.leaderId } : g,
        ),
      }))
      // Their answers to upcoming meetings are removed too: reload to get the new totals.
      sync(api.groups.removeMember(groupId, personId), () => void get().load())
    },
    sendGroupMessage: async (groupId, text, id) => {
      const message = await api.groups.send(groupId, { id, text })
      set((s) => ({
        // Already there: a realtime reload has counted it too.
        messageCounts: s.groupMessages.some((m) => m.id === message.id) ? s.messageCounts : withOneMore(s.messageCounts, groupId),
        groupMessages: put(s.groupMessages, message),
      }))
    },
    requestToJoin: async (groupId, message, id) => {
      const request = await api.groups.requestJoin(groupId, { id, message })
      set((s) => ({ groupRequests: [...s.groupRequests.filter((r) => !(r.groupId === groupId && r.personId === request.personId)), request] }))
    },
    withdrawJoinRequest: (request) => {
      dropRequest(request.id)
      sync(api.groups.withdrawRequest(request.groupId, request.id))
    },
    reviewJoinRequest: (request, status) => {
      dropRequest(request.id)
      sync(api.groups.reviewRequest(request.groupId, request.id, status), replaceGroup)
    },

    // ── Group meetings ──
    addGroupMeetings: async (groupId, input, id) => {
      const created = await api.groups.addMeetings(groupId, { ...input, id })
      set((s) => ({ groupMeetings: [...s.groupMeetings.filter((m) => !created.some((c) => c.id === m.id)), ...created] }))
    },
    updateGroupMeeting: async (meeting, patch) => {
      replaceMeeting(await api.groups.updateMeeting(meeting.groupId, meeting.id, patch))
    },
    cancelGroupMeeting: (meeting, cancelled) => {
      replaceMeeting({ ...meeting, cancelled })
      sync(api.groups.updateMeeting(meeting.groupId, meeting.id, { cancelled }), replaceMeeting)
    },
    removeGroupMeeting: (meeting) => {
      set((s) => ({ groupMeetings: s.groupMeetings.filter((m) => m.id !== meeting.id) }))
      sync(api.groups.removeMeeting(meeting.groupId, meeting.id))
    },
    answerGroupMeeting: (meeting, answer) => {
      replaceMeeting(withAnswer(meeting, get().currentUserId, answer))
      sync(api.groups.answerMeeting(meeting.groupId, meeting.id, answer), replaceMeeting)
    },

    // ── Group links ──
    addGroupLink: async (groupId, input, id) => {
      const created = await api.groups.addLink(groupId, { ...input, id })
      set((s) => ({ groupLinks: [...s.groupLinks.filter((l) => l.id !== created.id), created] }))
    },
    updateGroupLink: async (link, input) => {
      const saved = await api.groups.updateLink(link.groupId, link.id, input)
      set((s) => ({ groupLinks: s.groupLinks.map((l) => (l.id === saved.id ? saved : l)) }))
    },
    removeGroupLink: (link) => {
      set((s) => ({ groupLinks: s.groupLinks.filter((l) => l.id !== link.id) }))
      sync(api.groups.removeLink(link.groupId, link.id))
    },

    // ── Calendar & check-ins ──
    addEvent: async (input, id) => {
      const event = await api.events.create({ ...(eventPayload(input) as EventPayload), id })
      set((s) => ({ events: put(s.events, event).sort(byStart) }))
    },
    updateEvent: async (id, patch) => {
      const event = await api.events.update(id, nullify(eventPayload(patch)))
      set((s) => ({ events: put(s.events, event).sort(byStart) }))
      // More seats may confirm people on the waiting list: reload to see it.
      void get().load()
    },
    removeEvent: (id) => {
      set((s) => ({
        events: s.events.filter((e) => e.id !== id),
        registrations: s.registrations.filter((r) => r.eventId !== id),
        headcounts: s.headcounts.filter((h) => h.eventId !== id),
        eventRequests: s.eventRequests.map((r) => (r.eventId === id ? { ...r, eventId: undefined } : r)),
      }))
      sync(api.events.remove(id))
    },

    // ── Rooms and equipment ──
    addResource: async (input, id) => {
      const resource = await api.resources.create({ ...input, id })
      set((s) => ({ resources: put(s.resources, resource) }))
    },
    updateResource: async (id, patch) => {
      const resource = await api.resources.update(id, nullify(patch))
      set((s) => ({ resources: put(s.resources, resource) }))
    },
    removeResource: (id) => {
      set((s) => ({
        resources: s.resources.filter((r) => r.id !== id),
        events: s.events.map((e) => ({ ...e, bookings: e.bookings.filter((b) => b.resourceId !== id) })),
        eventRequests: s.eventRequests.map((r) => (r.roomId === id ? { ...r, roomId: undefined } : r)),
      }))
      sync(api.resources.remove(id))
    },

    // ── Event sign-ups ── (the server decides confirmed / waiting list)
    register: async (eventId, input, id) => {
      const saved = await api.events.register(eventId, { ...input, id })
      // The realtime reload may have brought it already, with the right counts.
      if (get().registrations.some((r) => r.id === saved.id)) return
      const seats = saved.status === 'confirmed' ? 'confirmedSeats' : 'waitlistSeats'
      set((s) => ({
        registrations: [...s.registrations, saved],
        events: s.events.map((e) => (e.id === eventId && e.registration ? { ...e, registration: { ...e.registration, [seats]: e.registration[seats] + saved.seats } } : e)),
      }))
    },
    cancelRegistration: (id) => {
      const registration = get().registrations.find((r) => r.id === id)
      if (!registration) return
      set((s) => ({
        registrations: s.registrations.filter((r) => r.id !== id),
        events: s.events.map((e) =>
          e.id === registration.eventId && e.registration
            ? {
                ...e,
                registration: {
                  ...e.registration,
                  confirmedSeats: e.registration.confirmedSeats - (registration.status === 'confirmed' ? registration.seats : 0),
                  waitlistSeats: e.registration.waitlistSeats - (registration.status === 'waitlist' ? registration.seats : 0),
                },
              }
            : e,
        ),
      }))
      // Freed seats may confirm people on the waiting list: reload to see it.
      sync(api.registrations.remove(id), () => void get().load())
    },
    checkIn: (input) => {
      if (get().checkIns.some((c) => c.personId === input.personId && c.eventId === input.eventId)) return
      const id = uid()
      set((s) => ({ checkIns: [...s.checkIns, { ...input, id, checkedInAt: new Date().toISOString() }] }))
      // The server is idempotent and may return an existing check-in with another id.
      sync(api.checkIns.create({ ...input, id }), (c) => set((s) => ({ checkIns: s.checkIns.map((x) => (x.id === id ? c : x)) })))
    },
    undoCheckIn: (checkInId) => {
      set((s) => ({ checkIns: s.checkIns.filter((c) => c.id !== checkInId) }))
      sync(api.checkIns.remove(checkInId))
    },
    addHeadcount: async (input, id) => {
      const created = await api.headcounts.create({ ...input, id })
      // The realtime reload may have brought it already.
      set((s) => ({ headcounts: [...s.headcounts.filter((h) => h.id !== created.id), created] }))
    },
    updateHeadcount: async (id, values) => {
      const updated = await api.headcounts.update(id, values)
      set((s) => ({ headcounts: s.headcounts.map((h) => (h.id === id ? updated : h)) }))
    },
    removeHeadcount: (id) => {
      set((s) => ({ headcounts: s.headcounts.filter((h) => h.id !== id) }))
      sync(api.headcounts.remove(id))
    },

    // ── Giving ── (the server sets the date, and the giver for members)
    addDonation: (input) => {
      const id = uid()
      set((s) => ({ donations: [{ ...input, id }, ...s.donations] }))
      const { date: _d, ...rest } = input
      sync(api.donations.create({ ...rest, id }), (d) => set((s) => ({ donations: s.donations.map((x) => (x.id === id ? d : x)) })))
      return id
    },

    // ── Announcements ──
    proposeAnnouncement: async (input, id) => {
      putAnnouncement(await api.announcements.create({ ...input, id }))
    },
    addAnnouncement: async (input, id) => {
      putAnnouncement(await api.announcements.create({ ...input, id, accept: true }))
    },
    updateAnnouncement: async (id, patch) => {
      replaceAnnouncement(await api.announcements.update(id, nullify(patch)))
    },
    acceptAnnouncement: (id) => {
      set((s) => ({ announcements: s.announcements.map((a) => (a.id === id ? { ...a, status: 'accepted', rejectionReason: undefined } : a)) }))
      sync(api.announcements.review(id, { status: 'accepted' }), replaceAnnouncement)
    },
    rejectAnnouncement: async (id, reason) => {
      replaceAnnouncement(await api.announcements.review(id, { status: 'rejected', reason }))
    },
    removeAnnouncement: (id) => {
      set((s) => ({ announcements: s.announcements.filter((a) => a.id !== id) }))
      sync(api.announcements.remove(id))
    },

    // ── Events proposed by members ──
    proposeEvent: async (input, id) => {
      const request = await api.eventRequests.create({ ...input, id })
      set((s) => ({ eventRequests: [...s.eventRequests.filter((r) => r.id !== request.id), request] }))
    },
    acceptEventRequest: async (requestId, input, id) => {
      const { request, event } = await api.eventRequests.accept(requestId, { ...(eventPayload(input) as EventPayload), id })
      replaceEventRequest(request)
      // A reload may have brought the event already.
      set((s) => ({ events: [...s.events.filter((e) => e.id !== event.id), event].sort(byStart) }))
    },
    rejectEventRequest: async (id, reason) => {
      replaceEventRequest(await api.eventRequests.reject(id, reason))
    },
    removeEventRequest: (id) => {
      set((s) => ({ eventRequests: s.eventRequests.filter((r) => r.id !== id) }))
      sync(api.eventRequests.remove(id))
    },

    // ── Accounts ──
    createAccount: async (input) => {
      const { account, link } = await api.accounts.create(input)
      set((s) => ({ accounts: [...s.accounts, account] }))
      return link
    },
    updateAccount: async (id, patch) => {
      const account = await api.accounts.update(id, patch)
      set((s) => ({ accounts: s.accounts.map((a) => (a.id === id ? account : a)), ...(account.role !== 'admin' && { tasks: withoutAssignee(s.tasks, id), pathwayFollowUps: withoutAssignee(s.pathwayFollowUps, id) }) }))
    },
    newAccountLink: async (id) => {
      const { account, link } = await api.accounts.newLink(id)
      set((s) => ({ accounts: s.accounts.map((a) => (a.id === id ? account : a)) }))
      return link
    },
    removeAccount: async (id) => {
      await api.accounts.remove(id)
      set((s) => ({ accounts: s.accounts.filter((a) => a.id !== id), tasks: withoutAssignee(s.tasks, id), pathwayFollowUps: withoutAssignee(s.pathwayFollowUps, id) }))
    },
  }
})

/** Lookup helper: id → person. */
export const usePeopleById = () => {
  const people = useAppStore((s) => s.people)
  return useMemo(() => new Map(people.map((p) => [p.id, p])), [people])
}
