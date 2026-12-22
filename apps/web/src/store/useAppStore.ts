import type {
  Announcement,
  Arrangement,
  Account,
  AccountLink,
  Organization,
  PublicPageSettings,
  Registration,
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
  CustomField,
  CustomFieldType,
  CustomValueInput,
  Donation,
  EventRequest,
  Form,
  FormAnswer,
  FormCount,
  Group,
  GroupJoinRequest,
  Headcount,
  Household,
  HouseholdMember,
  HouseholdRole,
  GroupLink,
  GroupMeeting,
  MeetingAnswer,
  OpenPosition,
  Person,
  PersonCustomValue,
  PersonList,
  Plan,
  PlanItem,
} from '@rassemble/shared'
import { useMemo } from 'react'
import { create } from 'zustand'
import { api, type AnnouncementInput, type CustomFieldInput, type EventPayload, type EventRequestInput, type FormInput, type FormUpdate, type GroupLinkInput, type HeadcountValues, type MeetingInput, type NewMeetingInput, type RegistrationInput, type TaskInput } from '../lib/api'
import { withoutSettledRequests } from '../modules/groups/groupUtils'
import { withAnswer, withoutPerson } from '../modules/groups/meetingUtils'
import { withArrangements } from '../modules/services/songArrangements'
import { withValues } from '../modules/people/customFields'
import { withoutHouseholdMember } from '../modules/people/householdUtils'
import { withoutAssignee, withoutTaskPerson } from '../modules/tasks/taskUtils'
import { ApiError, ConnectionError } from '../lib/http'
import { useAuthStore } from './useAuthStore'
import { useConnectionStore } from './useConnectionStore'

const uid = () => crypto.randomUUID()

type PlanInput = Pick<Plan, 'serviceTypeId' | 'title' | 'series' | 'date'>
type AssignmentInput = Pick<Assignment, 'personId' | 'teamId' | 'position'>
/** An event as the admin edits it: sign-up settings without the server's counts. */
export type EventInput = Omit<CalendarEvent, 'id' | 'registration'> & { registration?: RegistrationInput }

/** Event with sign-up settings, keeping the current counts (or zero for a new event). */
function withSettings(input: EventInput, id: string, previous?: CalendarEvent): CalendarEvent {
  const { registration, ...rest } = input
  if (!registration) return { ...rest, id }
  const counts = previous?.registration ?? { confirmedSeats: 0, waitlistSeats: 0 }
  return { ...rest, id, registration: { ...registration, confirmedSeats: counts.confirmedSeats, waitlistSeats: counts.waitlistSeats } }
}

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
}

interface Actions {
  /** Load (or reload) everything the user may see. */
  load: () => Promise<void>
  clear: () => void
  dismissError: () => void

  // Church information (admin)
  updateOrganization: (patch: Partial<Organization>) => void
  /** Not optimistic: what is public must match what the screen says. */
  updatePublicPage: (patch: Partial<PublicPageSettings>) => Promise<void>

  // People
  /** `customValues`: only the custom fields that change, saved with the fiche. */
  addPerson: (input: Omit<Person, 'id'>, customValues?: CustomValueInput[]) => string
  updatePerson: (id: string, patch: Partial<Omit<Person, 'id'>>, customValues?: CustomValueInput[]) => void
  removePerson: (id: string) => void
  /** Not optimistic: the server revalidates the whole file, then everything is reloaded. */
  importPeople: (request: ImportRequest) => Promise<ImportResult>
  /** Not optimistic: all or nothing on the server, then everything is reloaded. */
  mergePeople: (id: string, request: MergeRequest) => Promise<void>

  // Custom fields (admin). Not optimistic: refused when the name is taken or a removed choice is still used.
  addCustomField: (input: CustomFieldInput & { type: CustomFieldType }) => Promise<void>
  updateCustomField: (id: string, input: Partial<CustomFieldInput>) => Promise<void>
  moveCustomField: (id: string, direction: -1 | 1) => Promise<void>
  /** Its values on every fiche are erased. */
  removeCustomField: (id: string) => Promise<void>

  // Households (admin). A household without members disappears; fiches are never deleted.
  addHousehold: (input: Omit<Household, 'id'>) => void
  renameHousehold: (id: string, name: string) => void
  removeHousehold: (id: string) => void
  addHouseholdMembers: (id: string, members: HouseholdMember[]) => void
  setHouseholdRole: (id: string, personId: string, role: HouseholdRole) => void
  removeHouseholdMember: (id: string, personId: string) => void

  // Saved lists of fiches (admin): criteria only, the server finds the people
  /** Creates the list, or replaces it when `id` is given. Not optimistic: refused if its group or team was deleted. Returns its id. */
  savePersonList: (input: Omit<PersonList, 'id'>, id?: string) => Promise<string>
  removePersonList: (id: string) => void

  // Tasks (admin)
  addTask: (input: TaskInput) => void
  updateTask: (id: string, patch: Partial<TaskInput>) => void
  setTaskDone: (id: string, done: boolean) => void
  removeTask: (id: string) => void

  // Forms (admin). Not optimistic: the server says when answers would be lost.
  addForm: (input: FormInput & { id: string }) => Promise<void>
  updateForm: (id: string, input: FormUpdate) => Promise<void>
  setFormOpen: (id: string, open: boolean) => Promise<void>
  removeForm: (id: string, confirmedLoss?: number) => Promise<void>
  // The current user's own response. Not optimistic: the form may have closed or changed.
  respondToForm: (form: Form, answers: FormAnswer[]) => Promise<void>
  withdrawFormResponse: (formId: string) => Promise<void>

  // Services: plans
  addPlan: (input: PlanInput) => string
  updatePlan: (id: string, patch: Partial<PlanInput>) => void
  removePlan: (id: string) => void

  // Services: order of service
  addPlanItem: (planId: string, input: Omit<PlanItem, 'id'>) => void
  updatePlanItem: (planId: string, itemId: string, patch: Partial<Omit<PlanItem, 'id'>>) => void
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
  addServiceType: (input: Omit<ServiceType, 'id'>, teamIds: string[]) => string
  updateServiceType: (id: string, patch: Partial<Omit<ServiceType, 'id'>>, teamIds?: string[]) => void
  /** Not optimistic: refused while the type still has plans. */
  removeServiceType: (id: string) => Promise<void>
  /** Save a plan's order of service as its type's template. */
  saveTemplate: (serviceTypeId: string, items: TemplateItem[]) => void
  addTeam: (input: Omit<Team, 'id'>) => string
  updateTeam: (id: string, patch: Partial<Omit<Team, 'id'>>) => void
  removeTeam: (id: string) => void

  // Services: songs (admin)
  /** Songs and arrangements are saved before the form closes: it shows the server's refusal and keeps the text. */
  addSong: (input: SongInput) => Promise<void>
  updateSong: (id: string, patch: Partial<SongInput>) => Promise<void>
  removeSong: (id: string) => void
  /** Not optimistic: all or nothing on the server, then everything is reloaded. */
  importSongs: (songs: SongImportInput[]) => Promise<SongImportResult>
  /** Returns its id. */
  addArrangement: (songId: string, input: Omit<Arrangement, 'id'>) => Promise<string>
  updateArrangement: (songId: string, id: string, patch: Partial<Omit<Arrangement, 'id'>>) => Promise<void>
  setDefaultArrangement: (songId: string, id: string) => void
  removeArrangement: (songId: string, id: string) => void

  // Unavailabilities (members: their own)
  addUnavailability: (input: Omit<Unavailability, 'id'>) => void
  removeUnavailability: (id: string) => void
  /** Replaces a volunteer's preferences (members: their own). */
  saveServicePreference: (preference: ServicePreference) => void

  // Groups
  addGroup: (input: Omit<Group, 'id'>) => string
  updateGroup: (id: string, patch: Partial<Omit<Group, 'id'>>) => void
  removeGroup: (id: string) => void
  addGroupMembers: (groupId: string, personIds: string[]) => void
  /** The current user joins an open group. */
  joinGroup: (groupId: string) => void
  removeGroupMember: (groupId: string, personId: string) => void
  sendGroupMessage: (groupId: string, text: string) => void
  /** The current user asks to join; replaces an earlier refusal. */
  requestToJoin: (groupId: string, message: string) => void
  /** The author takes back their request. */
  withdrawJoinRequest: (request: GroupJoinRequest) => void
  /** The group's leader or an admin answers; accepting adds the person. */
  reviewJoinRequest: (request: GroupJoinRequest, status: 'accepted' | 'rejected') => void

  // Group meetings: the group's leader and admins manage them, each member answers for themself
  /** Not optimistic: the server computes the dates of the series. */
  addGroupMeetings: (groupId: string, input: NewMeetingInput) => Promise<void>
  /** Not optimistic: the server checks the new time. */
  updateGroupMeeting: (meeting: GroupMeeting, patch: MeetingInput) => Promise<void>
  cancelGroupMeeting: (meeting: GroupMeeting, cancelled: boolean) => void
  removeGroupMeeting: (meeting: GroupMeeting) => void
  answerGroupMeeting: (meeting: GroupMeeting, answer: MeetingAnswer) => void

  // Links of a group, managed by its leader and admins
  /** Not optimistic: the server checks the address and the number of links. */
  addGroupLink: (groupId: string, input: GroupLinkInput) => Promise<void>
  updateGroupLink: (link: GroupLink, input: GroupLinkInput) => Promise<void>
  removeGroupLink: (link: GroupLink) => void

  // Calendar & check-ins
  addEvent: (input: EventInput) => string
  /** Pass `registration: undefined` explicitly to close sign-ups. */
  updateEvent: (id: string, patch: Partial<EventInput>) => void
  removeEvent: (id: string) => void

  // Rooms and equipment (admin)
  addResource: (input: Omit<Resource, 'id'>) => string
  updateResource: (id: string, patch: Partial<Omit<Resource, 'id'>>) => void
  removeResource: (id: string) => void

  // Event sign-ups: members for themselves, admins for anyone
  register: (eventId: string, input: { seats: number; answer: string; personId?: string }) => void
  cancelRegistration: (id: string) => void
  checkIn: (input: { personId: string; eventId: string; eventName: string; date: string }) => void
  undoCheckIn: (checkInId: string) => void

  // Headcounts, without names (admin)
  /** Not optimistic: refused when someone else has just counted the same event. */
  addHeadcount: (input: Omit<Headcount, 'id'>) => Promise<void>
  updateHeadcount: (id: string, values: HeadcountValues) => Promise<void>
  removeHeadcount: (id: string) => void

  // Giving
  addDonation: (input: Omit<Donation, 'id'>) => string

  // Announcements: members propose and manage their pending requests; admins review
  /** Sends a request (pending), signed by the current user. */
  /** Not optimistic, like the next two: the form shows why the API refuses. */
  proposeAnnouncement: (input: AnnouncementInput) => Promise<void>
  /** Admin: creates an announcement already accepted. */
  addAnnouncement: (input: AnnouncementInput) => Promise<void>
  updateAnnouncement: (id: string, patch: Partial<AnnouncementInput>) => Promise<void>
  reviewAnnouncement: (id: string, status: 'accepted' | 'rejected', reason?: string) => void
  removeAnnouncement: (id: string) => void

  // Events proposed by members
  /** Not optimistic: refused when too many requests are already waiting. */
  proposeEvent: (input: EventRequestInput) => Promise<void>
  /** Admin. Not optimistic: a room may be taken, and the request then stays pending. */
  acceptEventRequest: (id: string, event: EventInput) => Promise<void>
  rejectEventRequest: (id: string, reason: string) => void
  removeEventRequest: (id: string) => void

  // Accounts (admin). Not optimistic: the server creates the one-time link.
  createAccount: (input: { personId: string; email: string; role: Role }) => Promise<AccountLink>
  updateAccount: (id: string, patch: { email?: string; role?: Role }) => Promise<void>
  newAccountLink: (id: string) => Promise<AccountLink>
  removeAccount: (id: string) => Promise<void>
}

export type AppState = Omit<BootstrapData, 'accounts' | 'households' | 'headcounts' | 'personLists' | 'tasks' | 'customFields' | 'customValues' | 'formCounts'> & { accounts: Account[]; households: Household[]; headcounts: Headcount[]; personLists: PersonList[]; tasks: Task[]; customFields: CustomField[]; customValues: PersonCustomValue[]; formCounts: FormCount[] } & Status & Actions

const EMPTY: Omit<BootstrapData, 'accounts' | 'households' | 'headcounts' | 'personLists' | 'tasks' | 'customFields' | 'customValues' | 'formCounts'> & { accounts: Account[]; households: Household[]; headcounts: Headcount[]; personLists: PersonList[]; tasks: Task[]; customFields: CustomField[]; customValues: PersonCustomValue[]; formCounts: FormCount[] } = {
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
  publicPage: undefined,
}

const byDate = (a: Plan, b: Plan) => a.date.localeCompare(b.date)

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
  const putForm = (form: Form) => set((s) => ({ forms: s.forms.some((f) => f.id === form.id) ? s.forms.map((f) => (f.id === form.id ? form : f)) : [form, ...s.forms] }))
  /** Writes the user's own response. Refused, the form has closed or changed: show it as it is now. */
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

  return {
    ...EMPTY,
    status: 'idle',
    error: null,

    load: async () => {
      const userId = useAuthStore.getState().session?.user.id
      // Signed out, or someone else signed in, since the request left.
      const outdated = () => useAuthStore.getState().session?.user.id !== userId
      // Automatic retries keep the current screen instead of blinking.
      if (get().status !== 'ready' && !useConnectionStore.getState().interrupted) set({ status: 'loading' })
      try {
        const data = await api.bootstrap()
        if (outdated()) return
        // The first load has just succeeded: forget why the previous attempts failed.
        set({ ...data, accounts: data.accounts ?? [], households: data.households ?? [], headcounts: data.headcounts ?? [], personLists: data.personLists ?? [], tasks: data.tasks ?? [], customFields: data.customFields ?? [], customValues: data.customValues ?? [], formCounts: data.formCounts ?? [], status: 'ready', ...(get().status !== 'ready' && { error: null }) })
      } catch (err) {
        if (outdated()) return
        if (get().status !== 'ready') set({ status: 'error', error: (err as Error).message })
        // An interruption has its own notice (DataGate) and the reload is automatic.
        else if (!(err instanceof ConnectionError)) set({ error: (err as Error).message })
      }
    },
    clear: () => set({ ...EMPTY, status: 'idle', error: null }),
    dismissError: () => set({ error: null }),

    // ── Church information ──
    updateOrganization: (patch) => {
      set((s) => ({ organization: { ...s.organization, ...patch } }))
      sync(api.organization.update(patch), (organization) => set({ organization }))
    },
    updatePublicPage: async (patch) => {
      const publicPage = await api.publicPage.update(patch)
      set({ publicPage })
    },

    // ── People ──
    addPerson: (input, customValues = []) => {
      const id = uid()
      set((s) => ({ people: [...s.people, { ...input, id }], customValues: withValues(s.customValues, id, customValues) }))
      sync(api.people.create({ ...input, id, customValues }))
      return id
    },
    updatePerson: (id, patch, customValues = []) => {
      set((s) => ({ people: s.people.map((p) => (p.id === id ? { ...p, ...patch } : p)), customValues: withValues(s.customValues, id, customValues) }))
      sync(api.people.update(id, { ...nullify(patch), customValues }))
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
    addCustomField: async (input) => {
      const field = await api.customFields.create(input)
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
    savePersonList: async (input, id) => {
      const list = id ? await api.personLists.update({ ...input, id }) : await api.personLists.create({ ...input, id: uid() })
      set((s) => ({ personLists: [...s.personLists.filter((l) => l.id !== list.id), list].sort((a, b) => a.name.localeCompare(b.name, 'fr')) }))
      return list.id
    },
    removePersonList: (id) => {
      set((s) => ({ personLists: s.personLists.filter((l) => l.id !== id) }))
      sync(api.personLists.remove(id))
    },

    // ── Tasks ──
    addTask: (input) => {
      const id = uid()
      set((s) => ({ tasks: [...s.tasks, { ...input, id, createdAt: new Date().toISOString() }] }))
      sync(api.tasks.create({ ...input, id }), replaceTask)
    },
    updateTask: (id, patch) => {
      set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }))
      sync(api.tasks.update(id, nullify(patch)), replaceTask)
    },
    setTaskDone: (id, done) => {
      set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, doneAt: done ? new Date().toISOString() : undefined } : t)) }))
      sync(api.tasks.update(id, { done }), replaceTask)
    },
    removeTask: (id) => {
      set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) }))
      sync(api.tasks.remove(id))
    },

    // ── Forms ──
    addForm: async (input) => putForm(await api.forms.create(input)),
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
    addHousehold: (input) => {
      const id = uid()
      set((s) => ({ households: [...s.households, { ...input, id }] }))
      sync(api.households.create({ ...input, id }), replaceHousehold)
    },
    renameHousehold: (id, name) => {
      set((s) => ({ households: s.households.map((h) => (h.id === id ? { ...h, name } : h)) }))
      sync(api.households.rename(id, name), replaceHousehold)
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
    addPlan: (input) => {
      const id = uid()
      set((s) => ({ plans: [...s.plans, { ...input, id, items: [], assignments: [] }].sort(byDate) }))
      sync(api.plans.create({ ...input, id }), replacePlan)
      return id
    },
    updatePlan: (id, patch) => {
      set((s) => ({ plans: s.plans.map((p) => (p.id === id ? { ...p, ...patch } : p)).sort(byDate) }))
      sync(api.plans.update(id, nullify(patch)), replacePlan)
    },
    removePlan: (id) => {
      set((s) => ({ plans: s.plans.filter((p) => p.id !== id), openPositions: s.openPositions.filter((o) => o.planId !== id), headcounts: s.headcounts.filter((h) => h.planId !== id) }))
      sync(api.plans.remove(id))
    },

    addPlanItem: (planId, input) => {
      const id = uid()
      patchPlan(planId, (p) => ({ ...p, items: [...p.items, { ...input, id }] }))
      sync(api.plans.addItem(planId, { ...input, id }), replacePlan)
    },
    updatePlanItem: (planId, itemId, patch) => {
      patchPlan(planId, (p) => ({ ...p, items: p.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)) }))
      sync(api.plans.updateItem(planId, itemId, nullify(patch)), replacePlan)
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
    addServiceType: (input, teamIds) => {
      const id = uid()
      set((s) => ({
        serviceTypes: [...s.serviceTypes, { ...input, id }],
        teams: s.teams.map((t) => (teamIds.includes(t.id) ? { ...t, serviceTypeIds: [...t.serviceTypeIds, id] } : t)),
      }))
      sync(api.serviceTypes.create({ ...input, id, teamIds }))
      return id
    },
    updateServiceType: (id, patch, teamIds) => {
      set((s) => ({
        serviceTypes: s.serviceTypes.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        ...(teamIds && {
          teams: s.teams.map((t) => {
            const others = t.serviceTypeIds.filter((x) => x !== id)
            return { ...t, serviceTypeIds: teamIds.includes(t.id) ? [...others, id] : others }
          }),
        }),
      }))
      sync(api.serviceTypes.update(id, { ...patch, ...(teamIds && { teamIds }) }), (type) =>
        set((s) => ({ serviceTypes: s.serviceTypes.map((t) => (t.id === id ? type : t)) })),
      )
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
    addTeam: (input) => {
      const id = uid()
      set((s) => ({ teams: [...s.teams, { ...input, id }] }))
      sync(api.teams.create({ ...input, id }), (team) => set((s) => ({ teams: s.teams.map((t) => (t.id === id ? team : t)) })))
      return id
    },
    updateTeam: (id, patch) => {
      set((s) => ({ teams: s.teams.map((t) => (t.id === id ? { ...t, ...patch } : t)) }))
      const { leaderId, ...rest } = patch
      sync(api.teams.update(id, { ...rest, ...('leaderId' in patch && { leaderId: leaderId ?? null }) }), (team) =>
        set((s) => ({ teams: s.teams.map((t) => (t.id === id ? team : t)) })),
      )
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
    addSong: async (input) => {
      putSong(await api.songs.create({ ...input, id: uid() }))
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
    addArrangement: async (songId, input) => {
      const id = uid()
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
    addUnavailability: (input) => {
      const id = uid()
      set((s) => ({ unavailabilities: [...s.unavailabilities, { ...input, id }].sort((a, b) => a.startDate.localeCompare(b.startDate)) }))
      sync(api.unavailabilities.create({ ...input, id }))
    },
    removeUnavailability: (id) => {
      set((s) => ({ unavailabilities: s.unavailabilities.filter((u) => u.id !== id) }))
      sync(api.unavailabilities.remove(id))
    },
    saveServicePreference: (preference) => {
      set((s) => ({ servicePreferences: [...s.servicePreferences.filter((p) => p.personId !== preference.personId), preference] }))
      sync(api.servicePreferences.save(preference))
    },

    // ── Groups ──
    addGroup: (input) => {
      const id = uid()
      const memberIds = input.leaderId && !input.memberIds.includes(input.leaderId) ? [input.leaderId, ...input.memberIds] : input.memberIds
      set((s) => ({ groups: [...s.groups, { ...input, memberIds, id }] }))
      const { memberIds: _m, ...rest } = input
      sync(api.groups.create({ ...rest, id }), replaceGroup)
      return id
    },
    updateGroup: (id, patch) => {
      set((s) => ({
        groups: s.groups.map((g) => {
          if (g.id !== id) return g
          const next = { ...g, ...patch }
          if (next.leaderId && !next.memberIds.includes(next.leaderId)) next.memberIds = [next.leaderId, ...next.memberIds]
          return next
        }),
      }))
      const { memberIds: _m, ...rest } = patch
      sync(api.groups.update(id, nullify(rest)), replaceGroup)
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
    sendGroupMessage: (groupId, text) => {
      const id = uid()
      set((s) => ({ groupMessages: [...s.groupMessages, { id, groupId, personId: s.currentUserId, text, sentAt: new Date().toISOString() }] }))
      sync(api.groups.send(groupId, { id, text }), (msg) => set((s) => ({ groupMessages: s.groupMessages.map((m) => (m.id === msg.id ? msg : m)) })))
    },
    requestToJoin: (groupId, message) => {
      const id = uid()
      const personId = get().currentUserId
      const request: GroupJoinRequest = { id, groupId, personId, message, status: 'pending', createdAt: new Date().toISOString() }
      set((s) => ({ groupRequests: [...s.groupRequests.filter((r) => !(r.groupId === groupId && r.personId === personId)), request] }))
      sync(api.groups.requestJoin(groupId, { id, message }), (saved) => set((s) => ({ groupRequests: s.groupRequests.map((r) => (r.id === id ? saved : r)) })))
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
    addGroupMeetings: async (groupId, input) => {
      const created = await api.groups.addMeetings(groupId, input)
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
    addGroupLink: async (groupId, input) => {
      const created = await api.groups.addLink(groupId, input)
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
    addEvent: (input) => {
      const id = uid()
      set((s) => ({ events: [...s.events, withSettings(input, id)].sort((a, b) => a.start.localeCompare(b.start)) }))
      sync(api.events.create({ ...(eventPayload(input) as EventPayload), id }), (event) =>
        set((s) => ({ events: s.events.map((e) => (e.id === id ? event : e)) })),
      )
      return id
    },
    updateEvent: (id, patch) => {
      const current = get().events.find((e) => e.id === id)
      if (!current) return
      const { registration: _r, ...base } = current
      const merged: EventInput = { ...base, ...(current.registration && { registration: current.registration }), ...patch }
      set((s) => ({ events: s.events.map((e) => (e.id === id ? withSettings(merged, id, current) : e)).sort((a, b) => a.start.localeCompare(b.start)) }))
      // More seats may confirm people on the waiting list: reload to see it.
      sync(api.events.update(id, nullify(eventPayload(patch))), () => void get().load())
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
    addResource: (input) => {
      const id = uid()
      set((s) => ({ resources: [...s.resources, { ...input, id }] }))
      sync(api.resources.create({ ...input, id }), (resource) => set((s) => ({ resources: s.resources.map((r) => (r.id === id ? resource : r)) })))
      return id
    },
    updateResource: (id, patch) => {
      set((s) => ({ resources: s.resources.map((r) => (r.id === id ? { ...r, ...patch } : r)) }))
      sync(api.resources.update(id, 'capacity' in patch ? nullify(patch) : patch), (resource) =>
        set((s) => ({ resources: s.resources.map((r) => (r.id === id ? resource : r)) })),
      )
    },
    removeResource: (id) => {
      set((s) => ({
        resources: s.resources.filter((r) => r.id !== id),
        events: s.events.map((e) => ({ ...e, bookings: e.bookings.filter((b) => b.resourceId !== id) })),
        eventRequests: s.eventRequests.map((r) => (r.roomId === id ? { ...r, roomId: undefined } : r)),
      }))
      sync(api.resources.remove(id))
    },

    // ── Event sign-ups ── (the server decides confirmed / waiting list; we guess the same way)
    register: (eventId, input) => {
      const s = get()
      const event = s.events.find((e) => e.id === eventId)
      if (!event?.registration) return
      const personId = input.personId ?? s.currentUserId
      if (s.registrations.some((r) => r.eventId === eventId && r.personId === personId)) return
      const { capacity, confirmedSeats, waitlistSeats } = event.registration
      const status: Registration['status'] = capacity == null || (waitlistSeats === 0 && confirmedSeats + input.seats <= capacity) ? 'confirmed' : 'waitlist'
      const id = uid()
      const registration: Registration = { id, eventId, personId, seats: input.seats, answer: input.answer, status, createdAt: new Date().toISOString() }
      const count = (e: CalendarEvent, r: Registration, sign: 1 | -1): CalendarEvent =>
        e.registration
          ? {
              ...e,
              registration: {
                ...e.registration,
                confirmedSeats: e.registration.confirmedSeats + (r.status === 'confirmed' ? sign * r.seats : 0),
                waitlistSeats: e.registration.waitlistSeats + (r.status === 'waitlist' ? sign * r.seats : 0),
              },
            }
          : e
      set((st) => ({ registrations: [...st.registrations, registration], events: st.events.map((e) => (e.id === eventId ? count(e, registration, 1) : e)) }))
      sync(api.events.register(eventId, { id, seats: input.seats, answer: input.answer, ...(input.personId && { personId: input.personId }) }), (saved) => {
        if (saved.status === status) return
        // The server saw other sign-ups first: adopt its status and fix the counts.
        set((st) => ({
          registrations: st.registrations.map((r) => (r.id === id ? saved : r)),
          events: st.events.map((e) => (e.id === eventId ? count(count(e, registration, -1), saved, 1) : e)),
        }))
      })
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
    addHeadcount: async (input) => {
      const created = await api.headcounts.create({ ...input, id: uid() })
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
    proposeAnnouncement: async (input) => {
      putAnnouncement(await api.announcements.create({ ...input, id: uid() }))
    },
    addAnnouncement: async (input) => {
      putAnnouncement(await api.announcements.create({ ...input, id: uid(), accept: true }))
    },
    updateAnnouncement: async (id, patch) => {
      replaceAnnouncement(await api.announcements.update(id, nullify(patch)))
    },
    reviewAnnouncement: (id, status, reason) => {
      set((s) => ({
        announcements: s.announcements.map((a) => (a.id === id ? { ...a, status, rejectionReason: status === 'rejected' ? reason : undefined } : a)),
      }))
      sync(api.announcements.review(id, { status, ...(reason && { reason }) }), replaceAnnouncement)
    },
    removeAnnouncement: (id) => {
      set((s) => ({ announcements: s.announcements.filter((a) => a.id !== id) }))
      sync(api.announcements.remove(id))
    },

    // ── Events proposed by members ──
    proposeEvent: async (input) => {
      const request = await api.eventRequests.create({ ...input, id: uid() })
      set((s) => ({ eventRequests: [...s.eventRequests.filter((r) => r.id !== request.id), request] }))
    },
    acceptEventRequest: async (id, input) => {
      const { request, event } = await api.eventRequests.accept(id, { ...(eventPayload(input) as EventPayload), id: uid() })
      replaceEventRequest(request)
      // A reload may have brought the event already.
      set((s) => ({ events: [...s.events.filter((e) => e.id !== event.id), event].sort((a, b) => a.start.localeCompare(b.start)) }))
    },
    rejectEventRequest: (id, reason) => {
      set((s) => ({ eventRequests: s.eventRequests.map((r) => (r.id === id ? { ...r, status: 'rejected', rejectionReason: reason } : r)) }))
      sync(api.eventRequests.reject(id, reason), replaceEventRequest)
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
      set((s) => ({ accounts: s.accounts.map((a) => (a.id === id ? account : a)), ...(account.role !== 'admin' && { tasks: withoutAssignee(s.tasks, id) }) }))
    },
    newAccountLink: async (id) => {
      const { account, link } = await api.accounts.newLink(id)
      set((s) => ({ accounts: s.accounts.map((a) => (a.id === id ? account : a)) }))
      return link
    },
    removeAccount: async (id) => {
      await api.accounts.remove(id)
      set((s) => ({ accounts: s.accounts.filter((a) => a.id !== id), tasks: withoutAssignee(s.tasks, id) }))
    },
  }
})

/** Lookup helper: id → person. */
export const usePeopleById = () => {
  const people = useAppStore((s) => s.people)
  return useMemo(() => new Map(people.map((p) => [p.id, p])), [people])
}
