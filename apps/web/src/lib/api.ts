import type { Allocation, AutoPlacement, AssignedPart, DepartmentPart, DepartmentRequest, PastRequests, RequestCursor, RequestDecision, RequestDesk, RequestSettings, RequestSettingsUpdate, RequestSubmission } from '@rassemble/shared'
import type {
  Announcement,
  Arrangement,
  Account,
  AccessRole,
  AccountRequestAcceptance,
  AccountRequestInput,
  AccountRequestReceipt,
  AccountRequestSeen,
  AccountRequestSettings,
  AccountLink,
  ApiKeyInput,
  CreatedApiKey,
  AuthResponse,
  CalendarSubscription,
  CalendarSubscriptionLink,
  ViewAsSession,
  InvitationInfo,
  Directory,
  DirectoryChoices,
  ReminderChoices,
  ReminderDevice,
  ReminderSettings,
  Role,
  Assignment,
  AssignmentStatus,
  BootstrapData,
  CalendarEvent,
  CheckIn,
  ChoiceList,
  ChildArrival,
  CommunityStats,
  CustomField,
  ListChoice,
  ListChoiceUses,
  CustomFieldType,
  CustomValueInput,
  Donation,
  EventImportPreview,
  EventImportRequest,
  EventRequest,
  Form,
  FormAnswer,
  FormQuestion,
  FormResponse,
  FullSong,
  Group,
  GroupJoinRequest,
  GroupLink,
  GroupMeeting,
  GroupMessage,
  Headcount,
  HistoryData,
  HistoryScope,
  Household,
  HouseholdMember,
  HouseholdRole,
  MeetingAnswer,
  NewPrivateMessage,
  OpenPosition,
  JournalFilters,
  JournalPage,
  Organization,
  Person,
  PrivateConversation,
  PrivateMessagePage,
  PrivateMessageReport,
  PrivateReportReceipt,
  PersonList,
  PersonListResult,
  PublicOrganization,
  PublicPage,
  PublicPageSettings,
  Plan,
  PlanItem,
  PlanItemPart,
  PlanLead,
  PlanProposal,
  Registration,
  RegistrationSettings,
  Resource,
  SentPrivateMessage,
  ServicePreference,
  ServiceType,
  Task,
  Team,
  TemplateItem,
  Unavailability,
  ImportPreview,
  InactivePerson,
  ImportRequest,
  ImportResult,
  MergePreview,
  MergeRequest,
  SongImportRequest,
  SongInput,
  SongImportResult,
  Automation,
  StoredFile,
  PastoralNote,
  Pathway,
  PathwayFollowUp,
  PathwayOutcome,
  PathwayStep,
} from '@rassemble/shared'
import { sessionKey } from './sessionKey'
import { currentAccess, useAuthStore } from '../store/useAuthStore'
import { useConnectionStore } from '../store/useConnectionStore'
import { useViewAsStore } from '../store/useViewAsStore'
import type { Changes } from './changes'
import type { Period } from './period'
import { ApiError, ConnectionError, readBody, readLimit, send, toApiError } from './http'

/** Sign-up settings as the admin edits them (the counts are computed by the server). */
export type AllocationInput = Pick<Allocation, 'name' | 'slots'>

export type RegistrationInput = Omit<RegistrationSettings, 'confirmedSeats' | 'waitlistSeats'>

/** What the API accepts for an event. */
export type EventPayload = Omit<CalendarEvent, 'id' | 'seriesId' | 'registration'> & { registration?: RegistrationPayload | null }
type RegistrationPayload = Omit<RegistrationInput, 'capacity' | 'deadline'> & { capacity?: number | null; deadline?: string | null }

/** Socket.IO id of this tab: the API skips it when broadcasting changes. */
let socketId: string | undefined
export const setSocketId = (id: string | undefined) => {
  socketId = id
}

async function request<T>(method: string, path: string, body?: unknown, retry = true): Promise<T> {
  const session = currentAccess()
  const { view, end } = useViewAsStore.getState()
  const token = session?.accessToken
  // A response (or a retry after a 401) cannot cross a change of account or effective rights.
  const checkSession = () => {
    if (session && sessionKey(currentAccess()?.user) !== sessionKey(session.user)) {
      throw new ApiError('Session expirée, reconnectez-vous', 401)
    }
  }
  const { setInterrupted } = useConnectionStore.getState()
  const interrupted = (err: unknown) => {
    setInterrupted(true)
    throw err
  }
  const res = await send(path, {
    method,
    ...((view || path.startsWith('/department-requests')) && { cache: 'no-store' as const }),
    headers: {
      // The browser writes the type of a form itself, with its separator.
      ...(body !== undefined && !(body instanceof FormData) && { 'content-type': 'application/json' }),
      ...(token && { authorization: `Bearer ${token}` }),
      ...(socketId && { 'x-socket-id': socketId }),
    },
    body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
    signal: method === 'GET' ? readLimit(path.startsWith('/files/')) : undefined,
  }).catch(interrupted)

  checkSession()
  // Never renewed: back to the super-admin's own account.
  if (res.status === 401 && view) {
    setInterrupted(false)
    end(view)
    throw await toApiError(res)
  }
  // Expired access token: refresh once, then replay.
  if (res.status === 401 && retry) {
    const outcome = await useAuthStore.getState().refresh()
    if (outcome === 'refreshed') {
      checkSession()
      return request<T>(method, path, body, false)
    }
    if (outcome === 'interrupted') throw new ConnectionError()
  } else {
    setInterrupted(false)
  }

  if (!res.ok) throw await toApiError(res)
  if (res.status === 204) return undefined as T
  const data = await readBody<T>(res).catch(interrupted)
  checkSession()
  return data
}

const get = <T>(path: string) => request<T>('GET', path)
const post = <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {})
const patch = <T>(path: string, body: unknown) => request<T>('PATCH', path, body)
const del = <T = void>(path: string) => request<T>('DELETE', path)

type New<T extends { id: string }> = Omit<T, 'id'> & { id?: string }

export type AccessRoleInput = Omit<AccessRole, 'id'>

/** `accessRoleIds`: delegated roles, for a member only. */
export type AccountInput = Pick<Account, 'personId' | 'email' | 'role' | 'accessRoleIds'>

/** What a member types in the announcement form (status and author are set by the server). */
export type AnnouncementInput = Pick<
  Announcement,
  'kind' | 'eventId' | 'title' | 'body' | 'startDate' | 'endDate' | 'contact' | 'eventDate' | 'eventTime' | 'location' | 'audience' | 'link' | 'channels'
>

/** What the group's leader types: date and times on the church's clock. */
export type MeetingInput = Pick<GroupMeeting, 'date' | 'startTime' | 'endTime' | 'location' | 'note'>
/** A new meeting, repeated or not. */
export type NewMeetingInput = MeetingInput & { everyWeeks?: 1 | 2; occurrences?: number }

/** A link of a group, as its leader types it. */
export type GroupLinkInput = Pick<GroupLink, 'title' | 'url' | 'note'>

/** What a member types to propose an event. */
export type EventRequestInput = Pick<EventRequest, 'title' | 'start' | 'durationMin' | 'location' | 'description' | 'roomId'>

/** People counted: the total, and the optional detail. */
export type HeadcountValues = Pick<Headcount, 'total' | 'adults' | 'children'>

export type AutomationInput = Omit<Automation, 'id' | 'active'>
/** What starts an automation does not change. */
export type AutomationChanges = Pick<Automation, 'title' | 'days' | 'assigneeId' | 'active'>

/** What a file belongs to: one of the two. */
export type FileOwner = Pick<StoredFile, 'songId' | 'groupId'>
const filesPath = ({ songId, groupId }: FileOwner) => (songId ? `/songs/${songId}/files` : `/groups/${groupId}/files`)

/** What an admin types for a task. */
export type TaskInput = Pick<Task, 'title' | 'details' | 'dueDate' | 'assigneeId' | 'personId'>

export type ListChoiceInput = Pick<ListChoice, 'name' | 'color'>

/** A custom field as an admin edits it: a choice without an id is a new one. */
export interface CustomFieldInput {
  name: string
  options: { id?: string; name: string }[]
}

/** A question as an admin edits it: without an id, it is a new one. */
export type FormQuestionInput = Omit<FormQuestion, 'id' | 'options'> & Pick<CustomFieldInput, 'options'> & { id?: string }

/** What an admin types for a form; a null deadline removes it. */
export type FormInput = Pick<Form, 'title' | 'intro'> & { deadline: string | null; questions: FormQuestionInput[] }

/** What a volunteer wishes, as typed. */
export type ServicePreferenceInput = Omit<ServicePreference, 'personId'>

/** `teamIds`: the teams that serve on this type. */
export type ServiceTypeUpdate = Omit<ServiceType, 'id'> & { teamIds: string[] }

/** `revision`: the version of the questions that was changed. `confirmedLoss`: number of answers the admin agrees to lose. */
export type FormUpdate = Changes<FormInput> & { revision: number; confirmedLoss?: number }

/** A pathway as an admin edits it: the whole list of steps, and where the people in a removed one go. A step with an unknown id is a new one. */
export type PathwayInput = Pick<Pathway, 'name' | 'steps'>
export type PathwayUpdate = Changes<PathwayInput> & { removedSteps?: { stepId: string; toStepId?: string }[] }

/** Someone placed in a pathway. */
export type PlacementInput = Required<Pick<PathwayFollowUp, 'pathwayId' | 'personId'>> & { stepId: PathwayStep['id']; assigneeId?: string }

/** Typed client for the REST API. */
export type RoleLead = PlanLead & { role: string; previous: PlanLead }

export const api = {
  bootstrap: () => get<BootstrapData>('/bootstrap'),
  departmentRequests: {
    desk: () => get<RequestDesk>('/department-requests'),
    settings: () => get<RequestSettings>('/department-requests/settings'),
    /** Refused with `loss` when open parts would be left without a recipient, without `confirmedLoss`. */
    save: (input: RequestSettingsUpdate, confirmedLoss = 0) => patch<RequestSettings>(`/department-requests/settings?confirmedLoss=${confirmedLoss}`, input),
    /** Finished requests, after the last one read. */
    pastMine: (after?: RequestCursor) => get<PastRequests<DepartmentRequest>>(`/department-requests/past/mine?${new URLSearchParams({ ...after })}`),
    pastInbox: (filters: { departmentId?: string; week?: string }, after?: RequestCursor) =>
      get<PastRequests<AssignedPart>>(`/department-requests/past/inbox?${new URLSearchParams({ ...filters, ...after })}`),
    submit: (input: RequestSubmission) => post<DepartmentRequest>('/department-requests', input),
    withdraw: (id: string) => post<DepartmentRequest>(`/department-requests/${id}/withdraw`),
    decide: (id: string, input: RequestDecision) => post<DepartmentPart>(`/department-requests/parts/${id}/decision`, input),
  },
  /** Portal discussions are read as a group member, separately from the admin history. */
  history: (scope: HistoryScope) => get<Partial<HistoryData>>(
    scope.startsWith('messages/') ? `/groups/${encodeURIComponent(scope.slice('messages/'.length))}/messages` : `/history/${scope}`,
  ),

  auth: {
    changePassword: (currentPassword: string, password: string) => post<AuthResponse>('/auth/password', { currentPassword, password }),
    linkInfo: (token: string) => get<InvitationInfo>(`/auth/links/${encodeURIComponent(token)}`),
    acceptLink: (token: string, password: string) => post<AuthResponse>(`/auth/links/${encodeURIComponent(token)}`, { password }),
  },

  organization: {
    /** Public: name and city, for the login page. */
    getPublic: () => get<PublicOrganization>('/organization'),
    update: (o: Changes<Organization>) => patch<Organization>('/organization', o),
  },

  publicPage: {
    /** Public: only `{ enabled: false }` while the page is off. */
    get: () => get<PublicPage>('/public-page'),
    update: (p: Changes<PublicPageSettings>) => patch<PublicPageSettings>('/public-page', p),
  },

  /** Admins only: totals, without any name. */
  stats: (period: Period) => get<CommunityStats>(`/stats?${new URLSearchParams({ from: period.from, to: period.to })}`),

  /** Admins only. One page, most recent first; `cursor` comes from the previous one. */
  journal: (filters: JournalFilters, cursor?: number) =>
    get<JournalPage>(`/journal?${new URLSearchParams({ ...filters, ...(cursor && { cursor: String(cursor) }) })}`),

  accounts: {
    create: (a: AccountInput) => post<{ account: Account; link: AccountLink }>('/accounts', a),
    update: (id: string, a: { email?: string; role?: Role }) => patch<Account>(`/accounts/${id}`, a),
    setAccessRoles: (id: string, accessRoleIds: string[], previous: string[]) =>
      request<Account>('PUT', `/accounts/${id}/access-roles`, { accessRoleIds, previous: { accessRoleIds: previous } }),
    setDonationsAccess: (id: string, seesDonations: boolean) => request<Account>('PUT', `/accounts/${id}/donations`, { seesDonations }),
    setPastoralAccess: (id: string, seesPastoral: boolean) => request<Account>('PUT', `/accounts/${id}/pastoral`, { seesPastoral }),
    newLink: (id: string) => post<{ account: Account; link: AccountLink }>(`/accounts/${id}/link`),
    remove: (id: string) => del(`/accounts/${id}`),
    viewAs: (id: string) => post<ViewAsSession>(`/accounts/${id}/view-as`),
  },

  accountRequests: {
    /** Public. */
    settings: () => get<AccountRequestSettings>('/account-requests/settings'),
    /** Public. The answer never says whether the address is known. */
    send: (r: AccountRequestInput) => post<AccountRequestReceipt>('/account-requests', r),
    updateSettings: (p: Changes<AccountRequestSettings>) => patch<AccountRequestSettings>('/account-requests/settings', p),
    accept: (id: string, a: AccountRequestAcceptance) => post<{ account: Account; person: Person }>(`/account-requests/${id}/accept`, a),
    reject: (id: string, previous: AccountRequestSeen) => post<{ id: string }>(`/account-requests/${id}/reject`, { previous }),
  },

  apiKeys: {
    /** The only answer that holds the key itself. */
    create: (k: ApiKeyInput & { id: string }) => post<CreatedApiKey>('/api-keys', k),
    remove: (id: string) => del(`/api-keys/${id}`),
  },

  accessRoles: {
    create: (r: AccessRoleInput & { id: string }) => post<AccessRole>('/access-roles', r),
    update: (id: string, r: Changes<AccessRoleInput>) => patch<AccessRole>(`/access-roles/${id}`, r),
    remove: (id: string) => del(`/access-roles/${id}`),
  },

  serviceTypes: {
    sabbathTemplate: () => get<TemplateItem[]>('/service-types/sabbath-template'),
    create: (t: New<ServiceType> & { teamIds?: string[] }) => post<ServiceType>('/service-types', t),
    update: (id: string, t: Changes<ServiceTypeUpdate>) => patch<ServiceType>(`/service-types/${id}`, t),
    /** Returns every type, in the new order. `past`: as for the custom fields. */
    move: (id: string, direction: -1 | 1, past?: string) => post<ServiceType[]>(`/service-types/${id}/move`, { direction, past }),
    /** Refused with `loss` when volunteers prefer it, without `confirmedLoss`. */
    remove: (id: string, confirmedLoss = 0) => del(`/service-types/${id}?confirmedLoss=${confirmedLoss}`),
  },

  teams: {
    create: (t: New<Team>) => post<Team>('/teams', t),
    update: (id: string, t: Changes<Omit<Team, 'id'>>) => patch<Team>(`/teams/${id}`, t),
    /** Refused with `loss` when assignments or open positions would be erased without `confirmedLoss`. */
    remove: (id: string, confirmedLoss = 0) => del(`/teams/${id}?confirmedLoss=${confirmedLoss}`),
  },

  songs: {
    create: (s: SongInput & { id?: string }) => post<FullSong>('/songs', s),
    update: (id: string, s: Changes<SongInput>) => patch<FullSong>(`/songs/${id}`, s),
    remove: (id: string) => del(`/songs/${id}`),
    /** All or nothing. `id`: of the import, the same when it is sent again. */
    import: (request: SongImportRequest) => post<SongImportResult>('/songs/import', request),
  },

  /** Every call returns the whole song. */
  arrangements: {
    create: (songId: string, a: New<Arrangement>) => post<FullSong>(`/songs/${songId}/arrangements`, a),
    /** `isDefault` makes it the song's default one. */
    update: (songId: string, id: string, a: Changes<Omit<Arrangement, 'id'>> & { isDefault?: true }) => patch<FullSong>(`/songs/${songId}/arrangements/${id}`, a),
    remove: (songId: string, id: string) => del<FullSong>(`/songs/${songId}/arrangements/${id}`),
  },

  unavailabilities: {
    create: (u: New<Unavailability>) => post<Unavailability>('/unavailabilities', u),
    remove: (id: string) => del(`/unavailabilities/${id}`),
  },

  servicePreferences: {
    /** Only the changed fields. */
    save: (personId: string, p: Changes<ServicePreferenceInput>) => request<ServicePreference>('PUT', `/service-preferences/${personId}`, p),
  },

  people: {
    /** The answer does not repeat the custom values. */
    create: (p: New<Person> & { customValues?: CustomValueInput[] }) => post<Person>('/people', p),
    update: (id: string, p: Changes<Omit<Person, 'id'>> & { customValues?: CustomValueInput[] }) => patch<Person>(`/people/${id}`, p),
    remove: (id: string) => del(`/people/${id}`),
    /** The whole directory, or the fiches of a saved list. */
    exportCsv: (listId?: string) => get<string>(`/people/export${listId ? `?list=${encodeURIComponent(listId)}` : ''}`),
    importTemplate: () => get<string>('/people/import/template'),
    /** Read-only: rows ready, in error, probable duplicates. */
    previewImport: (r: ImportRequest) => post<ImportPreview>('/people/import/preview', r),
    import: (r: ImportRequest) => post<ImportResult>('/people/import', r),
    /** Without any activity for three years, the oldest first. */
    inactive: () => get<InactivePerson[]>('/people/inactive'),
    /** Starts their three years again. */
    keep: (id: string) => post<{ personId: string }>(`/people/${id}/keep`),
    /** Read-only: what merging `absorbedId` into `id` would do. */
    mergePreview: (id: string, absorbedId: string) => get<MergePreview>(`/people/${id}/merge/${absorbedId}`),
    /** Irreversible: `id` stays, the other fiche is deleted. */
    merge: (id: string, r: MergeRequest) => post<Person>(`/people/${id}/merge`, r),
    /** Everything the app keeps about someone (admins), to save as a file. */
    data: (id: string) => get<object>(`/people/${id}/data`),
    /** The same for the signed-in person, without the admins' notes. */
    myData: () => get<object>('/me/data'),
  },

  /** Admins only. */
  listChoices: {
    create: (list: ChoiceList, c: ListChoiceInput & { id: string }) => post<ListChoice>(`/list-choices/${list}`, c),
    update: (list: ChoiceList, id: string, c: Changes<ListChoiceInput>) => patch<ListChoice>(`/list-choices/${list}/${id}`, c),
    /** Returns the whole list, in the new order. `past`: as for the custom fields. */
    move: (list: ChoiceList, id: string, direction: -1 | 1, past?: string) => post<ListChoice[]>(`/list-choices/${list}/${id}/move`, { direction, past }),
    uses: (list: ChoiceList, id: string) => get<ListChoiceUses>(`/list-choices/${list}/${id}/uses`),
    /** Refused with `loss` when `confirmedLoss` is not the number of uses to replace. */
    remove: (list: ChoiceList, id: string, replacement?: string, confirmedLoss = 0) =>
      del(`/list-choices/${list}/${id}?${new URLSearchParams({ ...(replacement && { replacement }), confirmedLoss: String(confirmedLoss) })}`),
  },

  /** Admins only. */
  customFields: {
    create: (f: CustomFieldInput & { id: string; type: CustomFieldType }) => post<CustomField>('/custom-fields', f),
    /** `options`: the whole list; refused if a choice left out is still used. */
    update: (id: string, f: Changes<CustomFieldInput>) => patch<CustomField>(`/custom-fields/${id}`, f),
    /** Returns every field, in the new order. */
    /** `past`: the neighbour to go past, so that the same move sent twice happens once. */
    move: (id: string, direction: -1 | 1, past?: string) => post<CustomField[]>(`/custom-fields/${id}/move`, { direction, past }),
    /** Its values go with it. */
    remove: (id: string) => del(`/custom-fields/${id}`),
  },

  personLists: {
    create: (l: PersonList) => post<PersonList>('/person-lists', l),
    /** The criteria are replaced all together. */
    update: (id: string, l: Changes<Omit<PersonList, 'id'>>) => patch<PersonList>(`/person-lists/${id}`, l),
    remove: (id: string) => del(`/person-lists/${id}`),
    /** Who is in the list right now. */
    people: (id: string) => get<PersonListResult>(`/person-lists/${encodeURIComponent(id)}/people`),
  },

  pastoralNotes: {
    create: (n: { id: string; personId: string; text: string }) => post<PastoralNote>('/pastoral-notes', n),
    update: (id: string, n: Changes<Pick<PastoralNote, 'text'>>) => patch<PastoralNote>(`/pastoral-notes/${id}`, n),
    remove: (id: string) => del(`/pastoral-notes/${id}`),
  },

  files: {
    add: (owner: FileOwner, file: File, id: string) => {
      const form = new FormData()
      form.set('id', id)
      form.set('name', file.name)
      form.set('file', file)
      return post<StoredFile>(filesPath(owner), form)
    },
    /** Its content. */
    read: (id: string) => get<Blob>(`/files/${id}`),
    remove: (file: StoredFile) => del(`${filesPath(file)}/${file.id}`),
  },

  automations: {
    create: (a: AutomationInput & { id: string }) => post<Automation>('/automations', a),
    update: (id: string, a: Changes<AutomationChanges>) => patch<Automation>(`/automations/${id}`, a),
    remove: (id: string) => del(`/automations/${id}`),
  },

  tasks: {
    create: (t: TaskInput & { id: string }) => post<Task>('/tasks', t),
    update: (id: string, t: Changes<TaskInput> & { done?: boolean }) => patch<Task>(`/tasks/${id}`, t),
    remove: (id: string) => del(`/tasks/${id}`),
  },

  forms: {
    create: (f: FormInput & { id: string }) => post<Form>('/forms', f),
    /** Refused with `loss` when answers would be erased without `confirmedLoss`. */
    update: (id: string, f: FormUpdate) => patch<Form>(`/forms/${id}`, f),
    open: (id: string) => post<Form>(`/forms/${id}/open`),
    close: (id: string) => post<Form>(`/forms/${id}/close`),
    remove: (id: string, confirmedLoss = 0) => del(`/forms/${id}?confirmedLoss=${confirmedLoss}`),
    responses: (id: string) => get<FormResponse[]>(`/forms/${id}/responses`),
    exportCsv: (id: string) => get<string>(`/forms/${id}/export`),
    /** The current user's own response, replaced as a whole. */
    respond: (id: string, revision: number, answers: FormAnswer[]) => request<FormResponse>('PUT', `/forms/${id}/response`, { revision, answers }),
    withdraw: (id: string) => del(`/forms/${id}/response`),
  },

  pathways: {
    create: (p: PathwayInput & { id: string }) => post<Pathway>('/pathways', p),
    update: (id: string, p: PathwayUpdate) => patch<Pathway>(`/pathways/${id}`, p),
    /** Refused with `loss` when finished follow-ups would be erased without `confirmedLoss`. */
    remove: (id: string, confirmedLoss = 0) => del(`/pathways/${id}?confirmedLoss=${confirmedLoss}`),
    place: ({ pathwayId, ...f }: PlacementInput & { id: string }) => post<PathwayFollowUp>(`/pathways/${pathwayId}/follow-ups`, f),
  },

  pathwayFollowUps: {
    assign: (id: string, assigneeId: string | null) => patch<PathwayFollowUp>(`/pathway-follow-ups/${id}`, { assigneeId }),
    /** Refused when the person has left `fromStepId` meanwhile. */
    move: (id: string, fromStepId: string, stepId: string) => post<PathwayFollowUp>(`/pathway-follow-ups/${id}/move`, { fromStepId, stepId }),
    end: (id: string, outcome: PathwayOutcome) => post<PathwayFollowUp>(`/pathway-follow-ups/${id}/end`, { outcome }),
    resume: (id: string) => post<PathwayFollowUp>(`/pathway-follow-ups/${id}/resume`),
  },

  households: {
    create: (h: New<Household>) => post<Household>('/households', h),
    rename: (id: string, h: Changes<Pick<Household, 'name'>>) => patch<Household>(`/households/${id}`, h),
    remove: (id: string) => del(`/households/${id}`),
    addMembers: (id: string, members: HouseholdMember[]) => post<Household>(`/households/${id}/members`, { members }),
    setRole: (id: string, personId: string, role: HouseholdRole) => patch<Household>(`/households/${id}/members/${personId}`, { role }),
    removeMember: (id: string, personId: string) => del(`/households/${id}/members/${personId}`),
  },

  plans: {
    create: (p: Pick<Plan, 'serviceTypeId' | 'title' | 'series' | 'date'> & { id?: string }) => post<Plan>('/plans', p),
    update: (id: string, p: Changes<Pick<Plan, 'serviceTypeId' | 'title' | 'series' | 'date'>>) => patch<Plan>(`/plans/${id}`, p),
    remove: (id: string) => del(`/plans/${id}`),
    addItem: (planId: string, it: New<PlanItem>) => post<Plan>(`/plans/${planId}/items`, it),
    /** By whoever leads this item. */
    updatePart: (planId: string, itemId: string, part: Changes<PlanItemPart>) => patch<Plan>(`/plans/${planId}/items/${itemId}/part`, part),
    /** `previous`: who was shown for the role. An item given to somebody else keeps them. */
    fillRoles: (planId: string, roles: RoleLead[]) => patch<Plan>(`/plans/${planId}/roles`, { roles }),
    updateItem: (planId: string, itemId: string, it: Changes<Omit<PlanItem, 'id'>>) => patch<Plan>(`/plans/${planId}/items/${itemId}`, it),
    /** `past`: the neighbour to go past, so that the same move sent twice happens once. */
    moveItem: (planId: string, itemId: string, direction: -1 | 1, past?: string) => post<Plan>(`/plans/${planId}/items/${itemId}/move`, { direction, past }),
    removeItem: (planId: string, itemId: string) => del<Plan>(`/plans/${planId}/items/${itemId}`),
    assign: (planId: string, a: Pick<Assignment, 'personId' | 'teamId' | 'position'> & { id?: string }) => post<Plan>(`/plans/${planId}/assignments`, a),
    setStatus: (planId: string, assignmentId: string, status: AssignmentStatus) => patch<Plan>(`/plans/${planId}/assignments/${assignmentId}`, { status }),
    unassign: (planId: string, assignmentId: string) => del<Plan>(`/plans/${planId}/assignments/${assignmentId}`),
    startLive: (planId: string) => post<Plan>(`/plans/${planId}/live/start`, {}),
    /** `from`: the moment seen under way, so that the same step sent twice happens once. */
    moveLive: (planId: string, from: string, direction: -1 | 1) => post<Plan>(`/plans/${planId}/live/move`, { from, direction }),
    stopLive: (planId: string) => post<Plan>(`/plans/${planId}/live/stop`, {}),
  },

  proposals: {
    /** Volunteers suggested for the empty seats: nothing is saved. */
    get: (planId: string) => get<PlanProposal>(`/plans/${planId}/proposal`),
    /** All or nothing: refused when a line is no longer possible. */
    accept: (planId: string, assignments: Pick<Assignment, 'personId' | 'teamId' | 'position'>[]) => post<Plan>(`/plans/${planId}/proposal`, { assignments }),
  },

  openPositions: {
    create: (o: OpenPosition) => {
      const { planId, ...rest } = o
      return post<OpenPosition>(`/plans/${planId}/open-positions`, rest)
    },
    setSeats: (id: string, o: Changes<Pick<OpenPosition, 'seats'>>) => patch<OpenPosition>(`/open-positions/${id}`, o),
    remove: (id: string) => del(`/open-positions/${id}`),
    /** Always for the signed-in user; returns the plan with the new assignment. */
    signUp: (id: string, assignmentId: string) => post<Plan>(`/open-positions/${id}/sign-up`, { id: assignmentId }),
  },

  groups: {
    create: (g: Omit<New<Group>, 'memberIds'>) => post<Group>('/groups', g),
    update: (id: string, g: Changes<Omit<Group, 'id' | 'memberIds'>>) => patch<Group>(`/groups/${id}`, g),
    remove: (id: string) => del(`/groups/${id}`),
    addMembers: (id: string, personIds: string[]) => post<Group>(`/groups/${id}/members`, { personIds }),
    join: (id: string) => post<Group>(`/groups/${id}/join`),
    requestJoin: (id: string, r: { id: string; message: string }) => post<GroupJoinRequest>(`/groups/${id}/requests`, r),
    withdrawRequest: (id: string, requestId: string) => del(`/groups/${id}/requests/${requestId}`),
    reviewRequest: (id: string, requestId: string, status: 'accepted' | 'rejected') => post<Group>(`/groups/${id}/requests/${requestId}/review`, { status }),
    removeMember: (id: string, personId: string) => del(`/groups/${id}/members/${personId}`),
    send: (id: string, m: { id: string; text: string }) => post<GroupMessage>(`/groups/${id}/messages`, m),
    /** `m.id`: of the first meeting. */
    addMeetings: (id: string, m: NewMeetingInput & { id: string }) => post<GroupMeeting[]>(`/groups/${id}/meetings`, m),
    updateMeeting: (id: string, meetingId: string, m: Changes<MeetingInput> & { cancelled?: boolean }) => patch<GroupMeeting>(`/groups/${id}/meetings/${meetingId}`, m),
    removeMeeting: (id: string, meetingId: string) => del(`/groups/${id}/meetings/${meetingId}`),
    answerMeeting: (id: string, meetingId: string, answer: MeetingAnswer) => request<GroupMeeting>('PUT', `/groups/${id}/meetings/${meetingId}/response`, { answer }),
    addLink: (id: string, l: GroupLinkInput & { id: string }) => post<GroupLink>(`/groups/${id}/links`, l),
    updateLink: (id: string, linkId: string, l: Changes<GroupLinkInput>) => patch<GroupLink>(`/groups/${id}/links/${linkId}`, l),
    removeLink: (id: string, linkId: string) => del(`/groups/${id}/links/${linkId}`),
  },

  events: {
    create: (e: EventPayload & { id: string }) => post<CalendarEvent>('/events', e),
    importTemplate: () => get<string>('/events/import/template'),
    /** Read-only: what the file would create. */
    previewImport: (r: Pick<EventImportRequest, 'file'>) => post<EventImportPreview>('/events/import/preview', r),
    /** All or nothing. `id`: of the import, the same when it is sent again. */
    import: (r: EventImportRequest) => post<ImportResult>('/events/import', r),
    /** `registration: null` closes sign-ups; null capacity/deadline clear them. */
    update: (id: string, e: Changes<EventPayload>) => patch<CalendarEvent>(`/events/${id}`, e),
    remove: (id: string) => del(`/events/${id}`),
    /** One event a day, all or nothing. `id`: of the series. */
    createSeries: (e: EventPayload & { id: string; dayCount: number }) => post<CalendarEvent[]>('/events/series', e),
    /** This day and those of its series still to come. */
    updateSeries: (id: string, e: Changes<EventPayload>) => patch<CalendarEvent[]>(`/events/${id}/series`, e),
    removeSeries: (id: string) => del(`/events/${id}/series`),
    register: (eventId: string, r: { id: string; seats: number; answer: string; personId?: string }) => post<Registration>(`/events/${eventId}/registrations`, r),
  },

  /** Notifications before a service, on one's own devices. */
  directory: {
    get: () => get<Directory>('/directory'),
    choose: (choices: DirectoryChoices & { listed: boolean }) => request<Directory>('PUT', '/directory/me', choices),
  },
  /** Read by the page that shows them only, by nobody but their two participants. */
  privateMessages: {
    list: () => get<PrivateConversation[]>('/private-messages'),
    /** Ids of the people who may be written to. */
    contacts: () => get<string[]>('/private-messages/contacts'),
    /** The latest messages, or those before this one. */
    page: (id: string, before?: string) => get<PrivateMessagePage>(`/private-messages/${id}?${new URLSearchParams(before ? { before } : {})}`),
    send: (message: NewPrivateMessage & { id: string }) => post<SentPrivateMessage>('/private-messages', message),
    read: (id: string, upTo: string) => post<PrivateConversation>(`/private-messages/${id}/read`, { upTo }),
    block: (id: string, blocked: boolean) => request<PrivateConversation>('PUT', `/private-messages/${id}/block`, { blocked }),
    remove: (id: string, messageId: string) => del<SentPrivateMessage>(`/private-messages/${id}/messages/${messageId}`),
    report: (id: string, messageId: string, reason: string) => post<PrivateReportReceipt>(`/private-messages/${id}/messages/${messageId}/report`, { reason }),
    reports: () => get<PrivateMessageReport[]>('/private-messages/reports'),
    handle: (reportId: string) => post<PrivateMessageReport>(`/private-messages/reports/${reportId}/handle`),
  },
  reminders: {
    get: () => get<ReminderSettings>('/reminders'),
    /** Without `choices`: those already made for this device, as answered. */
    add: (device: ReminderDevice, choices?: ReminderChoices) => request<ReminderChoices>('PUT', '/reminders/devices', { ...device, ...choices }),
    remove: (endpoint: string) => post<{ on: boolean }>('/reminders/devices/remove', { endpoint }),
  },
  calendarSubscription: {
    get: () => get<CalendarSubscription>('/calendar/subscription'),
    /** Creates the secret address, or replaces it (the previous one stops working). */
    renew: () => post<CalendarSubscriptionLink>('/calendar/subscription'),
    remove: () => del('/calendar/subscription'),
  },

  /** Splits of the people signed up to an event: buses, rooms, tables. */
  allocations: {
    create: (eventId: string, a: AllocationInput & { id: string }) => post<Allocation>(`/events/${eventId}/allocations`, a),
    update: (id: string, a: Changes<AllocationInput> & { shown?: boolean; confirmedLoss?: number }) => patch<Allocation>(`/allocations/${id}`, a),
    remove: (id: string, confirmedLoss?: number) => del(`/allocations/${id}${confirmedLoss === undefined ? '' : `?confirmedLoss=${confirmedLoss}`}`),
    place: (id: string, registrationId: string, slotId: string | null) => request<Allocation>('PUT', `/allocations/${id}/placements/${registrationId}`, { slotId }),
    auto: (id: string) => post<AutoPlacement>(`/allocations/${id}/auto`),
  },

  registrations: {
    /** Several days of an event at once: all or none. */
    create: (r: { id: string; eventIds: string[]; seats: number; answer: string }) => post<Registration[]>('/registrations', r),
    remove: (id: string) => del(`/registrations/${id}`),
  },

  resources: {
    create: (r: New<Resource>) => post<Resource>('/resources', r),
    update: (id: string, r: Changes<Omit<Resource, 'id'>>) => patch<Resource>(`/resources/${id}`, r),
    remove: (id: string) => del(`/resources/${id}`),
  },

  checkIns: {
    create: (c: Omit<New<CheckIn>, 'checkedInAt'>) => post<CheckIn>('/check-ins', c),
    remove: (id: string) => del(`/check-ins/${id}`),
    /** `withId`: check-in of a brother or sister, for the same code. */
    createChild: (c: Omit<New<CheckIn>, 'checkedInAt' | 'child'> & { withId?: string }) => post<ChildArrival>('/check-ins/children', c),
    leaveWithCode: (eventId: string, code: string) => post<CheckIn[]>('/check-ins/children/leave', { eventId, code }),
    leaveWithoutCode: (id: string, pickedUpBy: string) => post<CheckIn>(`/check-ins/${id}/leave`, { pickedUpBy }),
    cancelLeave: (id: string) => post<CheckIn>(`/check-ins/${id}/return`),
  },

  /** Admins only. */
  headcounts: {
    create: (h: New<Headcount>) => post<Headcount>('/headcounts', h),
    /** Replaces the three numbers: a detail left out is cleared. `previous`: the three as the form showed them. */
    update: (id: string, h: HeadcountValues & { previous?: HeadcountValues }) => request<Headcount>('PUT', `/headcounts/${id}`, h),
    remove: (id: string) => del(`/headcounts/${id}`),
    exportCsv: () => get<string>('/headcounts/export'),
  },

  announcements: {
    /** `accept` (admins only) creates it already accepted. */
    create: (a: AnnouncementInput & { id: string; accept?: boolean }) => post<Announcement>('/announcements', a),
    update: (id: string, a: Changes<AnnouncementInput>) => patch<Announcement>(`/announcements/${id}`, a),
    review: (id: string, r: { status: 'accepted' | 'rejected'; reason?: string; previous?: Partial<Announcement> }) => post<Announcement>(`/announcements/${id}/review`, r),
    remove: (id: string) => del(`/announcements/${id}`),
  },

  eventRequests: {
    create: (r: EventRequestInput & { id: string }) => post<EventRequest>('/event-requests', r),
    /** Creates the event `e`: the request, corrected if needed. */
    accept: (id: string, e: EventPayload & { id: string }) => post<{ request: EventRequest; event: CalendarEvent }>(`/event-requests/${id}/accept`, e),
    reject: (id: string, reason: string) => post<EventRequest>(`/event-requests/${id}/reject`, { reason }),
    remove: (id: string) => del(`/event-requests/${id}`),
  },

  donations: {
    create: (d: Omit<New<Donation>, 'date'>) => post<Donation>('/donations', d),
    update: (id: string, d: object) => patch<Donation>(`/donations/${id}`, d),
    remove: (id: string) => del(`/donations/${id}`),
  },
}
