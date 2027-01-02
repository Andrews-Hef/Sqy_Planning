// Domain model shared by every module.

/** The dropdown lists an admin changes in the settings: statuses of the fiches, categories of the events and services, kinds of groups. */
export type ChoiceList = 'statuses' | 'eventCategories' | 'groupCategories'

export type ChoiceColor = 'slate' | 'blue' | 'violet' | 'pink' | 'orange' | 'amber' | 'teal'

/** One choice of these lists. What uses it keeps its `id`: renaming it changes nothing else. */
export interface ListChoice {
  id: string
  name: string
  color: ChoiceColor
  /** Why it can be renamed but not removed: a rule of the application relies on it. */
  kept?: string
}

/** What uses a choice, counted before removing it. */
export interface ListChoiceUses {
  total: number
  /** "3 fiches et 1 liste enregistrée"; empty when nothing uses it. */
  detail: string
}

/** Id of a ListChoice of `statuses`. The rules of the application know 'membre', 'visiteur' and 'inactif'. */
export type MembershipStatus = string

/**
 * A directory entry, for those who manage the fiches and the person themself. Of the others, a member gets PublicPerson.
 */
export interface Person {
  id: string
  firstName: string
  lastName: string
  gender?: 'F' | 'M'
  email: string
  phone: string
  address: string
  city: string
  birthdate?: string // YYYY-MM-DD
  status: MembershipStatus
  tags?: string[]
  joinedAt?: string // YYYY-MM-DD
  notes?: string
}

/** What a member receives of someone else's fiche: their name. `status`: only for those who choose people, to leave the inactive ones out. */
export type PublicPerson = Pick<Person, 'id' | 'firstName' | 'lastName'> & Partial<Pick<Person, 'status'>>

export type HouseholdRole = 'adulte' | 'enfant'

/** People living together. Admins only: members never receive households. */
export interface Household {
  id: string
  name: string
  /** Never empty: a household without members is deleted. */
  members: HouseholdMember[]
}

export interface HouseholdMember {
  /** A person belongs to one household at most. */
  personId: string
  role: HouseholdRole
}

export type ContactField = 'email' | 'phone' | 'address'

/** What a saved list looks for: a fiche must meet every criterion present. Never the notes, never the gifts. */
export interface ListCriteria {
  status?: MembershipStatus
  /** `all`: carries every tag; `any`: at least one. */
  tags?: { values: string[]; match: 'all' | 'any' }
  /** Compared without accents, case or punctuation. */
  city?: string
  groupId?: string
  teamId?: string
  /** In years, both included. Someone without a birth date never matches. */
  age?: { min?: number; max?: number }
  /** Arrival date, YYYY-MM-DD, both included. */
  joined?: { from?: string; to?: string }
  /** Every one of them is empty on the fiche. */
  missing?: ContactField[]
  /** In a household, or in none. */
  household?: boolean
  /** On the custom fields, one each at most. */
  custom?: CustomCriterion[]
}

/**
 * What a custom field must hold. Besides `fieldId`, exactly one kind of condition, among those of its
 * type. A fiche where the field is not filled in only matches `empty`.
 */
export interface CustomCriterion {
  fieldId: string
  /** Not filled in. For every type. */
  empty?: true
  /** Text, compared without accents or case. */
  contains?: string
  /** Date, YYYY-MM-DD, both included. */
  from?: string
  to?: string
  /** Yes / no. */
  flag?: boolean
  /** Choice, or several: at least one of these option ids. */
  options?: string[]
}

export type CustomFieldType = 'text' | 'date' | 'boolean' | 'choice' | 'choices'

export interface CustomFieldOption {
  id: string
  name: string
}

/** A field added to the fiches by an admin. Admins only: even its name may be sensitive. */
export interface CustomField {
  id: string
  name: string
  /** Never changes once the field is created. */
  type: CustomFieldType
  /** In display order; empty unless `type` is "choice" or "choices". */
  options: CustomFieldOption[]
}

/** Text, day (YYYY-MM-DD), yes/no, the id of an option, or the ids of several (never none). */
export type CustomValue = string | boolean | string[]

/** A field filled in on a fiche. No entry: not filled in, which is not the same as `false`. */
export interface PersonCustomValue {
  personId: string
  fieldId: string
  value: CustomValue
}

/** Sent with a fiche: only these fields change; null empties one. */
export interface CustomValueInput {
  fieldId: string
  value: CustomValue | null
  /** What the field held when the form opened (null: not filled in). If it holds something else by now, the whole fiche is refused. */
  previous?: CustomValue | null
}

/** A saved list (admins only). Holds no person: the server works it out each time it is opened. */
export interface PersonList {
  id: string
  name: string
  criteria: ListCriteria
}

/** GET /api/person-lists/:id/people */
export interface PersonListResult {
  personIds: string[]
  /** Why the list cannot be worked out (its group was deleted…); `personIds` is then empty and means nothing. */
  problems: string[]
}

/** Something the admins have to do. Admins only: like the follow-up notes, never sent to a member. */
/** newVisitor: a fiche is created as a visitor. newMember: a fiche becomes a member. formResponse: someone answers a form for the first time. */
export type AutomationTrigger = 'newVisitor' | 'newMember' | 'formResponse'

/** « When this happens, create that task ». */
export interface Automation {
  id: string
  trigger: AutomationTrigger
  /** With formResponse only. */
  formId?: string
  /** Title of the task. */
  title: string
  /** Days given to do it. Absent: no due date. */
  days?: number
  /** Account of the admin in charge, like in Task. */
  assigneeId?: string
  active: boolean
}

export interface Task {
  id: string
  title: string
  /** May be empty. */
  details: string
  /** Last day to do it, YYYY-MM-DD in the church's time zone. */
  dueDate?: string
  /** Account (not fiche) of the admin in charge. Absent: nobody, or someone who is no longer an admin. */
  assigneeId?: string
  /** Fiche the task is about. */
  personId?: string
  createdAt: string // ISO
  /** Absent while the task is to do. */
  doneAt?: string // ISO
}

/** Steps someone goes through, one after the other (welcoming a visitor, membership…). Only for those who manage the pathways. */
export interface Pathway {
  id: string
  name: string
  /** In order, 20 at most. */
  steps: PathwayStep[]
}

export interface PathwayStep {
  id: string
  name: string
  /** Suggested number of days before moving on. Absent: no limit. */
  days?: number
}

/** `completed`: went to the end. `stopped`: left before. */
export type PathwayOutcome = 'completed' | 'stopped'

/** Someone in a pathway: once at a time in each. Once over, it stays with its dates. */
export interface PathwayFollowUp {
  id: string
  pathwayId: string
  personId: string
  /** Current step, or the last one once over. Absent only when over and the step was removed since. */
  stepId?: string
  /** When the person entered that step. */
  enteredAt: string // ISO
  /** Account of the admin in charge, same rules as for a task. */
  assigneeId?: string
  /** Absent while it goes on. */
  outcome?: PathwayOutcome
  endedAt?: string // ISO
  /** Every step entered and every end, oldest first. */
  events: PathwayEvent[]
}

export interface PathwayEvent {
  kind: 'entered' | PathwayOutcome
  /** Step entered; absent for an end, or when the step was removed. */
  stepId?: string
  at: string // ISO
}

/** A draft is never sent to a member; it is opened once ready, then closed and reopened at will. */
export type FormStatus = 'draft' | 'open' | 'closed'

/** Those of the custom fields, plus a text on several lines. */
export type FormQuestionType = CustomFieldType | 'long'

export interface FormQuestion {
  id: string
  title: string
  /** May be empty. */
  help: string
  /** Never changes once the form has a response. */
  type: FormQuestionType
  required: boolean
  /** In display order; empty unless `type` is "choice" or "choices". */
  options: CustomFieldOption[]
}

/** Questions written by an admin, answered by the members in the portal. */
export interface Form {
  id: string
  title: string
  /** May be empty. */
  intro: string
  /** Last day to answer, YYYY-MM-DD in the church's time zone. */
  deadline?: string
  status: FormStatus
  /** Grows each time the questions change. Sent back with an answer or an edit, which are refused if it is no longer the current one. */
  revision: number
  /** In display order. */
  questions: FormQuestion[]
  createdAt: string // ISO
}

/** A question left without an answer has no entry. */
export interface FormAnswer {
  questionId: string
  value: CustomValue
}

/** What one person answered: one per person and form. Seen by them and those who manage the forms only. */
export interface FormResponse {
  formId: string
  personId: string
  createdAt: string // ISO
  updatedAt: string // ISO
  answers: FormAnswer[]
}

/** Only for those who manage the forms. */
export interface FormCount {
  formId: string
  responses: number
}

/** Body of the 409 sent when a change would erase answers nobody agreed to lose. Send `loss` back to accept. */
export interface FormLossRefusal {
  message: string
  loss: number
}

export type AssignmentStatus = 'confirmed' | 'pending' | 'declined'

export interface Team {
  id: string
  name: string
  /** Tag used to suggest volunteers for this team. */
  tag: string
  positions: string[]
  /** Service types this team serves on (a plan shows the teams of its type). */
  serviceTypeIds: string[]
  leaderId?: string
}

export interface ServiceType {
  id: string
  name: string
  /** Default start time, HH:mm. */
  defaultTime: string
  /** Usual day, proposed for a new plan: 0 = Sunday … 6 = Saturday. Absent: no fixed day. */
  defaultWeekday?: number
  /** Color and name of its plans in the calendar, as for an event. */
  category: EventCategory
  /** Order of service copied into every new plan of this type. */
  template: TemplateItem[]
}

export type PlanItemKind = 'header' | 'song' | 'item' | 'media'

/** How the congregation takes part: « A », « D », « G » on a printed order of service. */
export type PlanPosture = 'sitting' | 'standing' | 'kneeling' | 'sittingStanding'

export type TechnicalNeed = 'handheldMic' | 'headsetMic' | 'standMic' | 'instrument' | 'soundtrack' | 'lectern'

/** Something to project: a video, slides… Without `url`, it is brought that day. */
export interface PlanMedia {
  label: string
  url?: string
}

export interface PlanItem {
  id: string
  kind: PlanItemKind
  title: string
  durationMin: number
  /** Bible text, theme, song book and number… */
  description?: string
  posture?: PlanPosture
  /** Who leads it, by role (« Prédicateur »): filled in once for all its items. */
  role?: string
  personId?: string
  /** Who leads it when it is not one fiche: a guest, several people. */
  leadName?: string
  /** Never empty. */
  needs?: TechnicalNeed[]
  technicalNotes?: string
  /** Never empty. */
  media?: PlanMedia[]
  /** Song from the library, for 'song' items. */
  songId?: string
  /** Arrangement chosen for that day; absent: the song's default one. */
  arrangementId?: string
  /** Key for that day, e.g. "La"; absent: the arrangement's key. */
  songKey?: string
}

/** What the person leading an item may fill in themself. */
export type PlanItemPart = Pick<PlanItem, 'description' | 'needs' | 'technicalNotes' | 'media'>

/** Who leads the items of a role. */
export type PlanLead = Pick<PlanItem, 'personId' | 'leadName'>

/** A plan item without its id, its person or what is projected that day: what a service type's template stores. */
export type TemplateItem = Pick<PlanItem, 'kind' | 'title' | 'durationMin' | 'description' | 'songId' | 'posture' | 'role' | 'needs' | 'technicalNotes'>

/** Without its lyrics: a screen that shows them reads them (`SongLyrics`). */
export interface Song {
  id: string
  title: string
  author: string
  /** Key of the default arrangement, e.g. "Sol". */
  key: string
  /** CCLI / SongSelect number, for copyright reporting. */
  ccli: string
  /** Link of the default arrangement. */
  link: string
  /** Other links (recording, sheet music, video), in order: 10 at most, beside those of the arrangements. */
  links: SongLink[]
  /** False for songs created before sections existed and never filled in. Absent for a member, who never receives lyrics. */
  hasLyrics?: boolean
  /** Never empty. The first one is the default. */
  arrangements: Arrangement[]
}

/** The lyrics of the song `id`, in order. */
export interface SongLyrics {
  id: string
  sections: SongSection[]
}

/** What every write of a song returns. */
export type FullSong = Song & SongLyrics

/** An address only, never a file. */
export interface SongLink {
  label: string
  url: string // http:// or https://
}

/** What the song form edits: the key and link go to the default arrangement. */
export type SongInput = Omit<FullSong, 'id' | 'arrangements' | 'hasLyrics'>

/** One way of playing a song. */
export interface Arrangement {
  id: string
  name: string
  /** Free text, e.g. "Sol", "F#m". */
  key: string
  /** Beats per minute. */
  tempo?: number
  /** Video, chart or recording. */
  link: string
  /** Chord chart as typed (chords above the words or in [brackets]); may be empty. */
  chart: string
}

export type SongSectionType = 'couplet' | 'pre-refrain' | 'refrain' | 'pont' | 'intro' | 'fin' | 'autre'

/** A song read from a text file and checked by the admin (POST /songs/import). */
export interface SongImportInput {
  title: string
  sections: SongSection[]
  /** Create it even if a song already has this title. */
  allowDuplicate?: boolean
}

export interface SongImportRequest {
  /** Id of the import, chosen by the app: sent again after a lost answer, it creates nothing more. */
  id?: string
  songs: SongImportInput[]
}

export interface SongImportResult {
  created: number
}

/** One part of a song's lyrics, e.g. "Couplet 2" or "Refrain". */
export interface SongSection {
  type: SongSectionType
  /** Optional number ("Couplet 2"). */
  number?: number
  /** Sung several times in a row: 2 for "x2". */
  repeat?: number
  text: string
}

/** A period when someone cannot serve (both dates included). */
export interface Unavailability {
  id: string
  personId: string
  startDate: string // YYYY-MM-DD
  endDate: string // YYYY-MM-DD
  reason: string
}

/** Part of the day a plan starts in, on the church's clock: before noon, from noon to 6 pm, from 6 pm. */
export type DayMoment = 'morning' | 'afternoon' | 'evening'

/** What a volunteer wishes, seen by them, the admins and those in charge of the planning. No entry: no preference. */
export interface ServicePreference {
  personId: string
  /** At most, per calendar month. Absent: no limit. */
  maxPerMonth?: number
  /** Types of plan they prefer. Empty: all of them. */
  serviceTypeIds: string[]
  /** Parts of the day they prefer. Empty: all of them. */
  moments: DayMoment[]
  /** They prefer to serve on the same day as their household. Members are never told who it is. */
  withHousehold: boolean
}

export interface Assignment {
  id: string
  personId: string
  teamId: string
  position: string
  status: AssignmentStatus
}

export interface Plan {
  /** Original duration when historical items are hidden for a delegated viewer. */
  totalDurationMin?: number
  id: string
  serviceTypeId: string
  title: string
  series?: string
  date: string // ISO datetime of the start
  /** Worked out by the API from `date`, never sent to it. */
  moment: DayMoment
  items: PlanItem[]
  assignments: Assignment[]
  /** Following the order of service during the day itself. Absent until someone starts it. */
  live?: PlanLive
}

/** Times are the server's. */
export interface PlanLive {
  /** The moment under way. Absent when every moment was removed meanwhile. */
  itemId?: string
  startedAt: string
  itemStartedAt: string
  endedAt?: string
}

/** A position of a plan that team members may take themselves. Absent: the position is closed. */
export interface OpenPosition {
  id: string
  planId: string
  teamId: string
  position: string
  /** People wanted in total, including those an admin scheduled. Someone who declined takes no seat. */
  seats: number
}

/** Volunteers the API suggests for the empty seats of a plan, for those in charge of the planning. Nothing is saved until one of them confirms the lines. */
export interface PlanProposal {
  lines: ProposedAssignment[]
  /** Seats nobody can take, with the reason in French. */
  empty: { teamId: string; position: string; seats: number; reason: string }[]
}

export interface ProposedAssignment extends Pick<Assignment, 'personId' | 'teamId' | 'position'> {
  /** Day of their latest service before this plan, YYYY-MM-DD. Absent: never served. */
  lastServedOn?: string
  /** Services in the year before this plan. */
  servedCount: number
  /** They prefer other types of plan: only suggested when nobody else can. */
  prefersOtherTypes: boolean
  /** They prefer other parts of the day: same treatment, after the types. */
  prefersOtherMoments: boolean
  /**
   * They prefer to serve on the same day as their household, and someone from it already serves that
   * day, or is suggested on this plan too. Absent: no such wish, or nobody from it.
   */
  withHousehold?: 'serving' | 'suggested'
}

/** Id of a ListChoice of `groupCategories`. The rules of the application know 'maison' and 'equipe'. */
export type GroupCategory = string

/**
 * open: anyone joins. request: the leader or an admin accepts each request.
 * confidential: only its members and admins know it exists; the leader or an admin adds people.
 */
export type GroupAccess = 'open' | 'request' | 'confidential'

export interface Group {
  id: string
  name: string
  category: GroupCategory
  description: string
  leaderId?: string
  /** Free text, e.g. "Mardi · 20:00". */
  schedule: string
  location: string
  access: GroupAccess
  memberIds: string[]
}

/** Request to join a group. It disappears once the person is a member. */
export interface GroupJoinRequest {
  id: string
  groupId: string
  personId: string
  message: string
  status: 'pending' | 'rejected'
  createdAt: string // ISO datetime
}

export interface GroupMessage {
  id: string
  groupId: string
  personId: string
  text: string
  sentAt: string // ISO datetime
}

/** One message between two people, as one of them reads it. */
export interface PrivateMessage {
  id: string
  /** Written by the one who reads. */
  mine: boolean
  /** null: deleted by its author. */
  text: string | null
  sentAt: string // ISO datetime
  /** Received, and already reported by the one who reads. The author is never told. */
  reported?: boolean
}

/** A private conversation, as one of its two participants reads it. Nobody else ever does. */
export interface PrivateConversation {
  id: string
  /** The other participant. */
  personId: string
  lastMessage: PrivateMessage
  unread: number
  /** The one who reads has blocked the other. Being blocked is never said. */
  blocked: boolean
  /** false, without saying why: blocked, account removed… */
  canWrite: boolean
}

export interface PrivateMessagePage {
  /** Oldest first. */
  messages: PrivateMessage[]
  /** Older ones remain: ask again before the first of these. */
  more: boolean
}

/** To a person: the conversation starts with its first message. */
export interface NewPrivateMessage {
  personId: string
  text: string
}

export interface SentPrivateMessage {
  conversation: PrivateConversation
  message: PrivateMessage
}

/** `read`: false when no super-admin but the author of the message can read this report for now. */
export interface PrivateReportReceipt {
  read: boolean
}

/** One reported message, copied when it was reported, never the rest of the conversation. Super-admins only, but its author. */
export interface PrivateMessageReport {
  id: string
  authorId: string
  /** null: that fiche was deleted since. */
  reporterId: string | null
  text: string
  sentAt: string // ISO datetime
  /** Empty when the person gave none. */
  reason: string
  createdAt: string // ISO datetime
  handledAt: string | null // ISO datetime
  /** Fiche of the super-admin who handled it; null when their account was removed. */
  handledBy: string | null
}

/** Admins only. */
export interface MessageCount {
  groupId: string
  messages: number
}

export type MeetingAnswer = 'yes' | 'no' | 'maybe'

/** A dated meeting of a group. */
export interface GroupMeeting {
  id: string
  groupId: string
  /** Date (YYYY-MM-DD) and times (HH:mm) on the church's clock: show these as they are. */
  date: string
  startTime: string
  endTime: string
  start: string // ISO datetime
  end: string // ISO datetime
  location: string
  note: string
  cancelled: boolean
  counts: Record<MeetingAnswer, number>
  /** The current user's answer. */
  myAnswer?: MeetingAnswer
  /** Who answered what: only for admins and the group's leader. */
  responses?: { personId: string; answer: MeetingAnswer }[]
}

/** A file put on a song or in a group: one of the two ids. Its content is read with GET /files/:id. */
export interface StoredFile {
  id: string
  songId?: string
  groupId?: string
  name: string
  type: 'application/pdf' | 'audio/mpeg' | 'audio/mp4'
  /** In bytes. */
  size: number
}

/** A useful link shared in a group: an address only. */
export interface GroupLink {
  id: string
  groupId: string
  title: string
  url: string // http:// or https://
  note: string
}

/** Id of a ListChoice of `eventCategories`. The rules of the application know 'culte', 'priere' and 'communaute'. */
export type EventCategory = string

export interface CalendarEvent {
  id: string
  title: string
  category: EventCategory
  start: string // ISO datetime
  durationMin: number
  location: string
  description?: string
  checkInEnabled: boolean
  /** Same for every day of an event that lasts several days: each day is an event of its own. */
  seriesId?: string
  /** Rooms and equipment booked for the event. */
  bookings: ResourceBooking[]
  /** Present when people can sign up for the event. */
  registration?: RegistrationSettings
}

/** Sign-up settings of an event, with live counts computed by the server. */
export interface RegistrationSettings {
  /** Seats available; undefined = unlimited. Beyond it, people go on the waiting list. */
  capacity?: number
  /** Last day to sign up (YYYY-MM-DD, inclusive); undefined = until the event starts. */
  deadline?: string
  /** Seats one person may take in a single sign-up (themselves + guests). */
  maxPerSignup: number
  /** Optional question asked at sign-up; empty = none. */
  question: string
  /** Seats taken by confirmed sign-ups. Read-only. */
  confirmedSeats: number
  /** Seats requested by people on the waiting list. Read-only. */
  waitlistSeats: number
}

export type ResourceKind = 'room' | 'equipment'

export interface Resource {
  id: string
  name: string
  kind: ResourceKind
  description: string
  /** Rooms: how many people fit (optional). */
  capacity?: number
  /** Equipment: how many units exist. Always 1 for a room. */
  quantity: number
}

export interface ResourceBooking {
  resourceId: string
  quantity: number
}

export type RegistrationStatus = 'confirmed' | 'waitlist'

export interface Registration {
  id: string
  eventId: string
  personId: string
  seats: number
  answer: string
  status: RegistrationStatus
  createdAt: string // ISO datetime
}

/** A way of splitting the people signed up to an event: buses, rooms, tables. */
export interface Allocation {
  id: string
  eventId: string
  name: string
  /** Whether each person sees their own place in the portal. */
  shown: boolean
  /** In the order chosen. */
  slots: AllocationSlot[]
  /** Confirmed sign-ups only, whole ones: the others are still to be placed. */
  placements: Placement[]
}

export interface AllocationSlot {
  id: string
  name: string
  /** Absent: no limit. */
  capacity?: number
}

export interface Placement {
  registrationId: string
  slotId: string
}

/** After placing automatically: how many people found a place, and how many did not. */
export type AutoPlacement = Allocation & { placed: number; unplaced: number }

/** My own place in a split shown to those signed up. */
export interface MyPlace {
  registrationId: string
  allocation: string
  slot: string
}

export interface CheckIn {
  id: string
  personId: string
  /** Id of the CalendarEvent or Plan the person checked in to. */
  eventId?: string
  eventName: string
  /** Event start (ISO). */
  date: string
  /** When the person actually arrived (ISO). */
  checkedInAt?: string
  /** A child left in care: its parent was given a code, never shown again. */
  child?: {
    /** When the child was given back (ISO). Absent: still here. */
    leftAt?: string
    /** Given back without the code: to whom. */
    pickedUpBy?: string
  }
}

/** Answer to the arrival of a child: the only time the code is given. */
export interface ChildArrival extends CheckIn {
  code: string
}

/**
 * Number of people present at an event or a service, without any name. Only for those who manage attendance.
 * Separate from the check-ins (CheckIn), which name people: the two are never added up.
 */
export interface Headcount {
  id: string
  /** Exactly one of eventId and planId; one headcount at most for each. Deleted with it. */
  eventId?: string
  planId?: string
  total: number
  /** Optional detail, absent when not counted. When both are given they add up to the total. */
  adults?: number
  children?: number
}

export type FundId = 'offrandes' | 'missions' | 'batiment' | 'solidarite' | 'cotisation'
export type PaymentMethod = 'carte' | 'virement' | 'cheque' | 'especes'

export interface Donation {
  id: string
  /** Undefined for anonymous gifts. */
  personId?: string
  amount: number // euros
  fund: FundId
  method: PaymentMethod
  date: string // ISO datetime
  recurring: boolean
}

export type RequestStatus = 'pending' | 'accepted' | 'rejected'

/** What every request carries (announcement or event). « Managers »: the admins and those in charge of the announcements, or of the events. */
export interface ReviewedRequest {
  status: RequestStatus
  /** Only for the author and managers. */
  rejectionReason?: string
  /** Only for the author and managers. */
  authorId?: string
  /** Only for the author and managers (ISO datetime). */
  createdAt?: string
}

/** An event proposed by a member. It joins the calendar only once accepted. */
export interface EventRequest extends ReviewedRequest {
  id: string
  title: string
  start: string // ISO datetime
  durationMin: number
  location: string
  description: string
  /** Room wished for (nothing is booked before the request is accepted). */
  roomId?: string
  /** The event created when it was accepted, unless deleted since. */
  eventId?: string
}

export type AnnouncementChannel = 'culte' | 'portail' | 'site'

/** An announcement proposed by a member (or created by a manager). */
export type AnnouncementKind = 'information' | 'priere'

export interface Announcement extends ReviewedRequest {
  id: string
  kind: AnnouncementKind
  /** The calendar event it is about: the date, time and place below are then the event's own. */
  eventId?: string
  title: string
  body: string
  /** First and last day it is shown (YYYY-MM-DD, both included). */
  startDate: string
  endDate: string
  /** Who to contact, shown with the announcement. */
  contact: string
  eventDate?: string // YYYY-MM-DD
  eventTime?: string // HH:mm
  location: string
  audience: string
  /** https:// link, or empty. */
  link: string
  channels: AnnouncementChannel[]
  /** When it was accepted (ISO datetime). */
  publishedAt?: string
  /** Last change of what members read, since it was accepted (ISO datetime). */
  changedAt?: string
}

// ─── API ──────────────────────────────────────────────────────────────────

export type Role = 'admin' | 'member'

/** Capabilities granted by custom roles. Full administration remains a separate account type. */
export type RolePermission = 'songs' | 'teams' | 'planning' | 'announcements' | 'attendance' | 'people' | 'pathways' | 'stats' | 'forms' | 'events'

/** Granted account by account, never by a role: an admin does not have them without being given them. */
export type PersonalPermission = 'giving' | 'pastoral'

export type Permission = RolePermission | PersonalPermission

export interface AccessRole {
  id: string
  name: string
  permissions: RolePermission[]
}

export interface AuthUser {
  /** Read from the database for each request, never taken from the token. */
  permissions?: Permission[]
  id: string
  email: string
  role: Role
  /** The directory entry linked to this account. */
  personId: string
  /** Account of the super-admin who looks through this one (« Voir comme »): read only, without the personal rights. */
  viewedBy?: string
}

/** « Voir comme »: an access of its own, short and never renewed. `user`: the person seen. */
export interface ViewAsSession {
  accessToken: string
  expiresInMs: number
  user: AuthUser
}

export interface AuthResponse {
  accessToken: string
  refreshToken: string
  user: AuthUser
}

/** Access to the app for one person of the directory (admin view). */
export interface Account {
  accessRoleIds?: string[]
  /** Sees who gave and how much. */
  seesDonations?: boolean
  /** Reads and writes the pastoral notes. */
  seesPastoral?: boolean
  id: string
  personId: string
  email: string
  role: Role
  /** invited: the invitation link has not been used yet. */
  status: 'active' | 'invited'
  lastLoginAt?: string
  /** Expiry of the pending invitation or reset link, if any. */
  linkExpiresAt?: string
}

/** Asked by someone without an account; neither an account nor a fiche before an admin accepts it. The address is not checked. */
export interface AccountRequest {
  id: string
  firstName: string
  lastName: string
  /** The one they will sign in with. */
  email: string
  phone: string
  message: string
  createdAt: string
}

export interface AccountRequestInput {
  id: string
  firstName: string
  lastName: string
  email: string
  phone: string
  message: string
  password: string
}

export interface AccountRequestSettings {
  /** Anyone may ask for an account from the sign-in page. */
  enabled: boolean
}

/** Always the same, whether or not the address is already known. */
export interface AccountRequestReceipt {
  received: true
}

export interface AccountRequestAcceptance {
  /** The account created. */
  id: string
  /** Existing fiche to link; absent: a new one is created. */
  personId?: string
  previous: AccountRequestSeen
}

/** What the screen showed of the request, and of the fiche chosen. */
export type AccountRequestSeen = Omit<AccountRequest, 'id' | 'createdAt'> & { person?: Pick<AccountRequest, 'firstName' | 'lastName' | 'email' | 'phone'> }

/** One-time link (invitation or password reset), shown once to the admin. */
export interface AccountLink {
  token: string
  expiresAt: string
}

/** What the invitation page shows before the password is chosen. */
export interface InvitationInfo {
  email: string
  firstName: string
  /** reset: the account already had a password. */
  kind: 'invite' | 'reset'
}

/** One's own calendar subscription (iCalendar address given to Google, Apple, Outlook…). */
export interface CalendarSubscription {
  active: boolean
  /** When the current address was created (ISO datetime). */
  createdAt?: string
}

/** The secret address's token, shown once when it is created or renewed. */
/** `publicKey`: what a browser needs to accept notifications. null: the site does not send any. */
export interface ReminderSettings {
  publicKey: string | null
}

/** What someone wants to receive on a device. */
export interface ReminderChoices {
  services: boolean
  announcements: boolean
  /** A private message has arrived: neither its text nor who wrote it. */
  messages: boolean
}

/** A device, as its browser describes it. The keys encrypt what is sent to it. */
export interface ReminderDevice {
  endpoint: string
  p256dh: string
  auth: string
}

export interface CalendarSubscriptionLink {
  token: string
  createdAt: string
}

/** Church information, edited by admins in Settings. */
export interface Organization {
  name: string
  /** City or campus, shown under the name. */
  city: string
  email: string
  phone: string
  website: string
  address: string
  /** SumUp payment link (https), empty when online giving is off. Never sent before sign-in. */
  donationUrl: string
  /** City whose sunset gives the hours of the sabbath; empty: `city`. */
  sunsetCity: string
}

/** What the login page may show before anyone signs in. */
export type PublicOrganization = Pick<Organization, 'name' | 'city'>

/** A button of the public page: a name and an https:// link. */
export interface PublicLink {
  label: string
  url: string
}

/** Settings of the public page /bienvenue (admins only). Everything is off by default. */
export interface PublicPageSettings {
  enabled: boolean
  /** Plain text, line breaks kept. */
  intro: string
  /** Usual service times, plain text, line breaks kept. */
  schedule: string
  /** Publishes the SumUp link (Organization.donationUrl), which is otherwise for signed-in people only. */
  showDonation: boolean
  /** Publishes the accepted announcements meant for the website, while their dates include today. */
  showAnnouncements: boolean
  /** In display order. */
  links: PublicLink[]
}

/** What anyone may read of an announcement: never who to contact, who asked, nor the review. */
export type PublicAnnouncement = Pick<Announcement, 'title' | 'body' | 'eventDate' | 'eventTime' | 'location' | 'audience' | 'link'>

/** GET /api/public-page, without signing in. Nothing else is sent while the page is off. */
export type PublicPage =
  | { enabled: false }
  | {
      enabled: true
      name: string
      city: string
      address: string
      intro: string
      schedule: string
      links: PublicLink[]
      /** Absent unless the admin publishes it. */
      donationUrl?: string
      /** Absent unless the admin publishes them. */
      announcements?: PublicAnnouncement[]
    }

/** What an access key may open, each with its own address: GET /external/<content>. */
export type ExternalContent = 'events' | 'services' | 'announcements'

/** An access key given to another tool (website, welcome screen). Read only, never with a name from the directory. */
export interface ApiKey {
  id: string
  name: string
  contents: ExternalContent[]
  /** First characters of the key, to recognise it: the key itself is not kept. */
  prefix: string
  createdAt: string // ISO
  /** Last day it works (YYYY-MM-DD, included). */
  endDate?: string
  /** Within an hour (ISO). Absent: never used. */
  lastUsedAt?: string
}

export interface ApiKeyInput {
  name: string
  contents: ExternalContent[]
  endDate?: string
}

export interface CreatedApiKey {
  apiKey: ApiKey
  /** The whole key, given once. Absent when the same form is sent again: it cannot be shown a second time. */
  secret?: string
}

/** GET /external/events. */
export interface ExternalEvent {
  title: string
  category: string
  start: string // ISO
  end: string // ISO
  location: string
  description: string
}

/** GET /external/services. */
export interface ExternalService {
  title: string
  type: string
  start: string // ISO
}

/** GET /external/announcements: what the public page shows of an announcement. */
export type ExternalAnnouncement = PublicAnnouncement

/** Everything the signed-in user may see, loaded in one request (GET /api/bootstrap). */
export interface BootstrapData {
  /** All role definitions for full administrators only. Others only see their effective grants. */
  accessRoles?: AccessRole[]
  permissions?: Permission[]
  currentUserId: string
  /** The church's time zone (IANA name), e.g. "Europe/Paris". */
  timeZone: string
  organization: Organization
  /** Members: their own fiche, and a PublicPerson for everyone else. */
  people: (Person | PublicPerson)[]
  /** Only those who receive the status of other people. */
  statuses?: ListChoice[]
  eventCategories: ListChoice[]
  groupCategories: ListChoice[]
  teams: Team[]
  serviceTypes: ServiceType[]
  /**
   * By date. Those in charge of the planning: those from `plansSince` on. Members: those to come and those of the last day; other people's
   * refusals are left out of the assignments. Everyone: also the latest ones where they were scheduled.
   */
  plans: Plan[]
  /** Those in charge of the planning only: first day (YYYY-MM-DD) from which `plans` holds every plan, always the first of a month. */
  plansSince?: string
  /** Upcoming plans only. Members: those of the teams they belong to. */
  openPositions: OpenPosition[]
  /** Those who manage songs or plans: the library. Members: the songs of the plans above where they are scheduled. */
  songs: Song[]
  /** Those in charge of the planning: everyone's. Members: their own only. Without those that ended before last month: GET /history/plans has them. */
  unavailabilities: Unavailability[]
  /** Those in charge of the planning: everyone's. Members: their own only. */
  servicePreferences: ServicePreference[]
  /** Always empty: only pages that read GET /history show check-ins. Kept so that a tab opened before an update still works. */
  checkIns: CheckIn[]
  groups: Group[]
  /** Only the latest message of each group the user belongs to. */
  groupMessages: GroupMessage[]
  /** Admins only: every group's. */
  messageCounts?: MessageCount[]
  /** Of the groups the user belongs to, without those over for more than a day: the page of the group reads them. */
  groupMeetings: GroupMeeting[]
  /** Members: only for the groups they belong to. Oldest first. */
  groupLinks: GroupLink[]
  /** Of the songs given above, and of the user's groups (every group for an admin). */
  files: StoredFile[]
  /** The user's own requests, plus the pending ones they can review (leader: their groups; admin: all). */
  groupRequests: GroupJoinRequest[]
  /** By start, from the first of last month on, plus the older ones that came from one of `eventRequests`. */
  events: CalendarEvent[]
  /** Those who manage events or attendance only: first day (YYYY-MM-DD) from which `events` holds every event. */
  eventsSince?: string
  resources: Resource[]
  /** The user's own only, for the events above (which carry the counts). */
  registrations: Registration[]
  /** The reader's own places, in the splits shown to those signed up. */
  myPlaces?: MyPlace[]
  /** The user's own. */
  donations: Donation[]
  /**
   * Members: their own requests and the accepted portal announcements shown today. Those who manage them: the requests
   * to review, those whose last day is not before the first of last month and their own; the page reads the others.
   */
  announcements: Announcement[]
  /** Those who manage the events: all. Members: their own only. */
  eventRequests: EventRequest[]
  /** Those who manage the forms: all, the latest first. Members: those open today only. */
  forms: Form[]
  /** The user's own only, for the forms above. Those who manage the forms read the others' with GET /forms/:id/responses. */
  formResponses: FormResponse[]
  /** Those who manage the forms only. */
  formCounts?: FormCount[]
  /** Admins only: who can sign in. */
  accounts?: Account[]
  /** Admins only. */
  households?: Household[]
  /** Those who manage attendance only. */
  headcounts?: Headcount[]
  personLists?: PersonList[]
  /** Admins only: open tasks. The full list is available with GET /history/tasks. */
  tasks?: Task[]
  /** Admins only. */
  automations?: Automation[]
  /** Those who manage the pathways only, by name. */
  pathways?: Pathway[]
  /** Those who manage the pathways only: those going on. The page of a pathway or of a person reads those over. */
  pathwayFollowUps?: PathwayFollowUp[]
  /** Admins only, in display order. */
  customFields?: CustomField[]
  /** Admins only: every fiche's. */
  customValues?: PersonCustomValue[]
  /** Admins only: settings of the public page. */
  publicPage?: PublicPageSettings
  /** Admins only: requests for an account to accept or refuse. */
  accountRequests?: AccountRequest[]
  /** Admins only. */
  accountRequestSettings?: AccountRequestSettings
  /** Admins only: the access keys given to other tools. */
  apiKeys?: ApiKey[]
  /** Number of private messages not read yet, and nothing else about them. Absent: this account does not have them (minor, « Voir comme »). */
  privateUnread?: number
  /** Super-admins only: reported messages not handled yet, without those they wrote themselves. */
  privateReports?: number
}

/**
 * What grows year after year. /bootstrap gives everyone what is recent, their own part and admins all open tasks and follow-ups going on;
 * admin pages read more with GET /history/<HistoryScope>. The portal uses GET /groups/:id/messages.
 */
export type HistoryData = Pick<BootstrapData, 'checkIns' | 'groupMessages' | 'groupMeetings' | 'donations' | 'plans' | 'registrations' | 'tasks' | 'events' | 'unavailabilities' | 'announcements' | 'pathwayFollowUps'> & {
  /** Never in /bootstrap, whoever asks. */
  songLyrics?: SongLyrics[]
  /** Never in /bootstrap either: only for those given the right, and never those about themselves. Latest first. */
  pastoralNotes?: PastoralNote[]
  /** Never in /bootstrap either: only with the whole list of sign-ups of an event. */
  allocations?: Allocation[]
}

/** A dated note about someone, read only by the accounts given the right « Suivi pastoral ». */
export interface PastoralNote {
  id: string
  personId: string
  text: string
  /** Fiche of its author, the only one who may change it. Absent: the account was removed. */
  authorId?: string
  createdAt: string
  editedAt?: string
}

/** Every donation, every plan (and unavailability), every task, every event, one event with its check-ins and registrations (or the check-ins of a plan), every announcement, every pastoral note, the follow-ups of a pathway, the check-ins, the plans and the follow-ups of a person, the messages and meetings of a group (`messages/` in the portal), the lyrics of a song, those of the songs of a plan. */
export type HistoryScope = 'donations' | 'pastoral' | 'plans' | 'tasks' | 'events' | 'announcements' | `pathways/${string}` | `events/${string}` | `people/${string}` | `groups/${string}` | `messages/${string}` | `songs/${string}` | `plans/${string}/songs`

/** Socket.IO event name sent after any change: clients reload their data. */
export type RealtimeEvent = 'invalidate'

/** Admins only: a fiche without any activity for three years. Never deleted by the app itself. */
export interface InactivePerson {
  personId: string
  /** YYYY-MM-DD. Never comes from a gift. */
  lastActivity: string
}

// ─── Import des fiches (admin) ────────────────────────────────────────────

/** Person fields a CSV column can be mapped to. */
export type ImportField = 'firstName' | 'lastName' | 'gender' | 'email' | 'phone' | 'address' | 'city' | 'birthdate' | 'status' | 'tags' | 'joinedAt' | 'notes' | 'household' | 'householdRole'

/** What a column can be mapped to: a field of the fiche, or a custom field by its id. */
export type ImportTarget = ImportField | `custom:${string}`

/** Column index (0-based) chosen for each target; absent or null: not imported. */
export type ImportMapping = Partial<Record<ImportTarget, number | null>>

/** What the admin sends to preview or import a file. The file travels as base64, unchanged. */
export interface ImportRequest {
  /** Id of the import, chosen by the app: sent again after a lost answer, it creates nothing more. */
  id?: string
  file: string
  mapping?: ImportMapping
  /** Used for rows without a gender. Absent: left empty. */
  defaultGender?: 'F' | 'M'
  /** Line numbers of probable duplicates to create anyway (never overwrites a fiche). */
  includeDuplicates?: number[]
  /** The file is an export of the app: keep its dates in the future, badly written e-mails, long lists of tags… */
  keepDoubtful?: boolean
  /** Give back the first 0, or the +, to phones cut by a spreadsheet: 612345678, 33612345678. */
  completePhones?: boolean
  /** By `ImportHousehold.key`: the household to join, or null for a new one. Expected for each one that has `existing`. */
  households?: Record<string, string | null>
}

/** A household named in the file. The rows with the same name, whatever the case and accents, live together. */
export interface ImportHousehold {
  key: string
  name: string
  /** Its rows: only those imported count. */
  lines: number[]
  /** Households that already have this name, with the names of their members. */
  existing: { id: string; name: string; members: string[] }[]
}

export interface ImportRow {
  /** Line number in the file (the header is line 1). */
  line: number
  status: 'ready' | 'error' | 'duplicate'
  errors: string[]
  /** To check, without preventing the import. */
  warnings: string[]
  /** For duplicates: who it looks like, and why. */
  duplicateOf?: { name: string; reason: 'email' | 'name'; line?: number }
  person: Pick<Person, 'firstName' | 'lastName' | 'email' | 'phone' | 'city' | 'birthdate'>
}

export interface ImportPreview {
  /** Of a text file. */
  encoding?: 'utf-8' | 'windows-1252' | 'utf-16'
  delimiter?: ',' | ';' | '\t'
  /** Of an Excel file: the sheet that was read. */
  sheet?: string
  headers: string[]
  mapping: ImportMapping
  /** About the columns: several possible ones for a field, or left out although they are filled. */
  notices: string[]
  rows: ImportRow[]
  /** `doubtful`: rows in error, or kept by `keepDoubtful`, because of a value the form accepts but a file should not hold. `cutPhones`: see `completePhones`. */
  counts: { ready: number; error: number; duplicate: number; doubtful: number; cutPhones: number }
  households: ImportHousehold[]
}

export interface ImportResult {
  created: number
  skippedDuplicates: number
}

// ─── Import des événements (droit « événements ») ─────────────────────────

/** What is sent to preview or import a file. The file travels as base64, unchanged. */
export interface EventImportRequest {
  /** Id of the import, chosen by the app: sent again after a lost answer, it creates nothing more. */
  id?: string
  file: string
  /** Line numbers of probable duplicates to create anyway (never changes an existing event). */
  includeDuplicates?: number[]
}

export interface EventImportRow {
  /** Line number in the file (the header is line 1). */
  line: number
  status: 'ready' | 'error' | 'duplicate'
  errors: string[]
  /** To check, without preventing the import. */
  warnings: string[]
  /** For duplicates: same title at the same time as an earlier line, or as an existing event without `line`. */
  duplicateOf?: { line?: number }
  /** What could be read: in error, some of it is missing. */
  event: Pick<CalendarEvent, 'title' | 'location'> & Partial<Pick<CalendarEvent, 'start' | 'durationMin' | 'category'>>
}

export interface EventImportPreview {
  /** Columns left out although they are filled. */
  notices: string[]
  rows: EventImportRow[]
}

// ─── Journal des modifications (admin) ────────────────────────────────────

export type JournalAction = 'create' | 'update' | 'delete' | 'export'

/** What a journal line is about. The API maps each route to one of these; the web app gives them a French label. */
export type JournalType =
  | 'departmentRequest'
  | 'privateMessage'
  | 'requestSettings'
  | 'accessRole'
  | 'account'
  | 'accountRequest'
  | 'accountRequestSettings'
  | 'allocation'
  | 'announcement'
  | 'apiKey'
  | 'automation'
  | 'childPickup'
  | 'assignment'
  | 'calendarSubscription'
  | 'checkIn'
  | 'customField'
  | 'donation'
  | 'event'
  | 'eventRequest'
  | 'form'
  | 'formClosing'
  | 'formOpening'
  | 'group'
  | 'groupLink'
  | 'file'
  | 'headcount'
  | 'household'
  | 'listChoice'
  | 'meeting'
  | 'message'
  | 'openPosition'
  | 'organization'
  | 'pathway'
  | 'pathwayEntry'
  | 'pathwayExit'
  | 'pastoralNote'
  | 'pathwayFollowUp'
  | 'person'
  | 'personList'
  | 'plan'
  | 'planItem'
  | 'publicPage'
  | 'registration'
  | 'resource'
  | 'servicePreference'
  | 'serviceType'
  | 'song'
  | 'task'
  | 'team'
  | 'unavailability'
  | 'viewAs'

/** Who did what, when, on which object. Never what the object contained. */
export interface JournalEntry {
  id: number
  at: string // ISO
  action: JournalAction
  type: JournalType
  /** Absent when the write concerns several objects (an import) or a single settings row. */
  objectId?: string
  /** Absent for a write made without an account. The name is absent once the account is deleted. */
  author?: { id: string; name?: string }
}

export interface JournalPage {
  /** Most recent first. */
  entries: JournalEntry[]
  /** Send it back as `cursor` for the following page; absent on the last one. */
  nextCursor?: number
}

export interface JournalFilters {
  type?: JournalType
  /** Account id, or `deleted` for every account that no longer exists. */
  author?: string
  /** ISO instants: `from` included, `to` excluded. */
  from?: string
  to?: string
}

// ─── Fusion de deux fiches (admin) ────────────────────────────────────────

/** Which fiche a value comes from: the one that stays, or the one that disappears. */
export type MergeSource = 'kept' | 'absorbed'

/** One choice per field, all required. 'both': tags united, notes put end to end. */
export type MergeChoices = Record<Exclude<keyof Person, 'id' | 'tags' | 'notes'>, MergeSource> & Record<'tags' | 'notes', MergeSource | 'both'>

export interface MergeRequest {
  absorbedId: string
  choices: MergeChoices
  /** Which value stays, for each custom field filled in differently on the two fiches. */
  customChoices?: { fieldId: string; source: MergeSource }[]
}

/** What the absorbed fiche brings, counted by the server without changing anything. */
export interface MergePreview {
  /** Only the kinds of data the absorbed fiche has. */
  relations: {
    key: string
    label: string
    /** Attached to the kept fiche as they are. */
    moved: number
    /** Already on both fiches (same group, same event…): the two become one. */
    merged: number
    /** E.g. the total amount of the gifts. */
    detail?: string
  }[]
  /** What the admin should know before confirming. */
  warnings: string[]
  /** Reasons why the merge is refused, empty when it is possible. */
  blockers: string[]
}

// ─── Statistiques (admin et délégué) ──────────────────────────────────────

/** GET /api/stats?from&to: totals only, never a name or an id. */
export interface CommunityStats {
  /** Days covered, YYYY-MM-DD, both included. `to` is never after today. */
  from: string
  to: string
  /** Fiches today, whatever the period. */
  total: number
  /** Today's statuses: the past ones are not kept anywhere. */
  /** One per status, in the order of the list, even those nobody has. */
  statuses: { id: MembershipStatus; name: string; count: number }[]
  /** People who are not `inactif`, today. */
  active: {
    total: number
    /** In years, both included; the last bracket has no `max`. */
    ages: { min: number; max?: number; count: number }[]
    withoutBirthdate: number
    inGroup: number
    inTeam: number
    inHousehold: number
  }
  /** Every month of the period, oldest first. The first and last ones only cover the days of the period. */
  months: StatsMonth[]
}

export interface StatsMonth {
  /** YYYY-MM */
  month: string
  /** Fiches whose arrival date is in this month. */
  arrivals: number
  /** Today's fiches that had arrived by the end of this month. */
  people: number
  /** Number of headcounts. */
  headcounts: number
  /** Sum of the headcounts and mean of one; null without headcount, which does not mean zero. Never mixed with the check-ins. */
  attendance: number | null
  averageAttendance: number | null
}

export type * from './department-requests'

/** What someone shows in the members' directory, besides their name. */
export interface DirectoryChoices {
  showPhone: boolean
  showEmail: boolean
  showCity: boolean
  showBirthday: boolean
}

export interface DirectoryPerson {
  id: string
  firstName: string
  lastName: string
  phone?: string
  email?: string
  city?: string
  /** MM-DD: the year is never given. */
  birthday?: string
}

/** The members who chose to appear in it, in alphabetical order. */
export interface Directory {
  /** null: whoever asks is not in it. */
  mine: DirectoryChoices | null
  /** Under 18: cannot appear in it. */
  minor: boolean
  people: DirectoryPerson[]
}
