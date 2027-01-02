/**
 * Conversion des lignes Prisma vers les types partagés (@rassemble/shared) :
 * dates → chaînes ISO, Decimal → number, null → champ absent.
 */
import type { Allocation,
  Announcement,
  Arrangement,
  AuthUser,
  Assignment,
  CalendarEvent,
  CheckIn,
  Donation,
  EventRequest,
  Form,
  FormResponse,
  Group,
  GroupJoinRequest,
  GroupLink,
  GroupMeeting,
  GroupMessage,
  Headcount,
  Household,
  ListCriteria,
  OpenPosition,
  PastoralNote,
  Pathway,
  PathwayFollowUp,
  Person,
  PersonList,
  PublicPerson,
  Plan,
  PlanItem,
  PlanLive,
  PlanMedia,
  PlanPosture,
  Registration,
  Resource,
  ReviewedRequest,
  ServicePreference,
  ServiceType,
  FullSong,
  Song,
  SongLink,
  SongLyrics,
  SongSection,
  Automation,
  StoredFile,
  Task,
  Team,
  TechnicalNeed,
  TemplateItem,
  Unavailability,
} from '@rassemble/shared'
import { can } from '../auth/decorators'
import { toFormAnswers } from '../forms/rules'
import type * as db from '../generated/prisma/client'
import { wallClock } from '../groups/rules'
import { dayMoment, memberPlansSince } from '../services/rules'

const day = (d: Date) => d.toISOString().slice(0, 10)
const opt = <T>(v: T | null): T | undefined => (v === null ? undefined : v)

export const toPerson = (p: db.Person): Person => ({
  id: p.id,
  firstName: p.firstName,
  lastName: p.lastName,
  gender: opt(p.gender),
  email: p.email,
  phone: p.phone,
  address: p.address,
  city: p.city,
  birthdate: p.birthdate ? day(p.birthdate) : undefined,
  status: p.status,
  tags: p.tags,
  joinedAt: day(p.joinedAt),
  notes: opt(p.notes),
})

/**
 * What a member may see of someone else: their name only. No status, contact
 * details, gender, tags or arrival date. Fields are listed one by one so a new
 * column of Person is never shown to members by accident.
 */
export const toPublicPerson = (p: db.Person): PublicPerson => ({
  id: p.id,
  firstName: p.firstName,
  lastName: p.lastName,
})

export const HOUSEHOLD_INCLUDE = { members: { select: { personId: true, role: true }, orderBy: { role: 'asc' } } } as const

export const toHousehold = (h: db.Household & { members: { personId: string; role: db.HouseholdRole }[] }): Household => ({
  id: h.id,
  name: h.name,
  members: h.members.map((m) => ({ personId: m.personId, role: m.role })),
})

export const ALLOCATION_INCLUDE = {
  slots: {
    orderBy: { position: 'asc' },
    // A placement left by a sign-up that is no longer confirmed counts for nothing.
    include: { placements: { where: { registration: { status: 'confirmed' } }, orderBy: { registrationId: 'asc' }, select: { registrationId: true } } },
  },
} as const

export const toAllocation = (a: db.Allocation & { slots: (db.AllocationSlot & { placements: { registrationId: string }[] })[] }): Allocation => ({
  id: a.id,
  eventId: a.eventId,
  name: a.name,
  shown: a.shown,
  slots: a.slots.map((s) => ({ id: s.id, name: s.name, capacity: opt(s.capacity) })),
  placements: a.slots.flatMap((s) => s.placements.map((p) => ({ registrationId: p.registrationId, slotId: s.id }))),
})

export const toPersonList = (l: db.PersonList): PersonList => ({ id: l.id, name: l.name, criteria: l.criteria as ListCriteria })

export const toTask = (t: db.Task): Task => ({
  id: t.id,
  title: t.title,
  details: t.details,
  dueDate: t.dueDate ? day(t.dueDate) : undefined,
  assigneeId: opt(t.assigneeId),
  personId: opt(t.personId),
  createdAt: t.createdAt.toISOString(),
  doneAt: t.doneAt?.toISOString(),
})

export const toAutomation = (a: db.Automation): Automation => ({
  id: a.id,
  trigger: a.trigger,
  formId: opt(a.formId),
  title: a.title,
  days: a.days ?? undefined,
  assigneeId: opt(a.assigneeId),
  active: a.active,
})

export const NOTE_INCLUDE = { author: { select: { personId: true } } } as const

export const toPastoralNote = (n: db.PastoralNote & { author: { personId: string } | null }): PastoralNote => ({
  id: n.id,
  personId: n.personId,
  text: n.text,
  authorId: n.author?.personId,
  createdAt: n.createdAt.toISOString(),
  editedAt: n.editedAt?.toISOString(),
})

export const PATHWAY_INCLUDE = { steps: { orderBy: { position: 'asc' } } } as const

export const toPathway = (p: db.Pathway & { steps: db.PathwayStep[] }): Pathway => ({
  id: p.id,
  name: p.name,
  steps: p.steps.map((s) => ({ id: s.id, name: s.name, days: opt(s.days) })),
})

export const FOLLOW_UP_INCLUDE = { events: { orderBy: { id: 'asc' } } } as const

export const toFollowUp = (f: db.PathwayFollowUp & { events: db.PathwayEvent[] }): PathwayFollowUp => ({
  id: f.id,
  pathwayId: f.pathwayId,
  personId: f.personId,
  stepId: opt(f.stepId),
  enteredAt: f.enteredAt.toISOString(),
  assigneeId: opt(f.assigneeId),
  outcome: opt(f.outcome),
  endedAt: f.endedAt?.toISOString(),
  events: f.events.map((e) => ({ kind: e.kind, stepId: opt(e.stepId), at: e.at.toISOString() })),
})

export const FORM_INCLUDE = { questions: { include: { options: { orderBy: { position: 'asc' } } }, orderBy: { position: 'asc' } } } as const satisfies db.Prisma.FormInclude

/** Without any count: who answered, or how many, is for the admins only. */
export const toForm = (f: db.Prisma.FormGetPayload<{ include: typeof FORM_INCLUDE }>): Form => ({
  id: f.id,
  title: f.title,
  intro: f.intro,
  deadline: f.deadline ? day(f.deadline) : undefined,
  status: f.status,
  revision: f.revision,
  questions: f.questions.map((q) => ({ id: q.id, title: q.title, help: q.help, type: q.type, required: q.required, options: q.options.map(({ id, name }) => ({ id, name })) })),
  createdAt: f.createdAt.toISOString(),
})

export const RESPONSE_INCLUDE = { answers: { include: { question: { select: { type: true } } }, orderBy: { id: 'asc' } } } as const satisfies db.Prisma.FormResponseInclude

export const toFormResponse = (r: db.Prisma.FormResponseGetPayload<{ include: typeof RESPONSE_INCLUDE }>): FormResponse => ({
  formId: r.formId,
  personId: r.personId,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
  answers: toFormAnswers(r.answers),
})

/** Teams are always loaded with the ids of their service types. */
export const TEAM_INCLUDE = { serviceTypes: { select: { id: true } } } as const

export const toTeam = (t: db.Team & { serviceTypes: { id: string }[] }): Team => ({
  id: t.id,
  name: t.name,
  tag: t.tag,
  positions: t.positions,
  serviceTypeIds: t.serviceTypes.map((st) => st.id),
  leaderId: opt(t.leaderId),
})

const KINDS = new Set(['header', 'song', 'item', 'media'])
export const POSTURES = ['sitting', 'standing', 'kneeling', 'sittingStanding'] as const satisfies readonly PlanPosture[]
export const TECHNICAL_NEEDS = ['handheldMic', 'headsetMic', 'standMic', 'instrument', 'soundtrack', 'lectern'] as const satisfies readonly TechnicalNeed[]
const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined)
const filled = <T>(list: T[]) => (list.length ? list : undefined)
const without = <T extends object>(row: T) => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined)) as T

/** JSON in the database: keep only well-formed ones, in order. */
const toMedia = (json: unknown): PlanMedia[] =>
  (Array.isArray(json) ? (json as unknown[]) : [])
    .filter((m): m is PlanMedia => typeof m === 'object' && m !== null && typeof (m as PlanMedia).label === 'string')
    .map(({ label, url }) => without({ label, url: text(url) }))

/** The template is JSON in the database: keep only well-formed items. */
export function toTemplate(json: unknown): TemplateItem[] {
  if (!Array.isArray(json)) return []
  return json
    .filter((it): it is Record<string, unknown> => typeof it === 'object' && it !== null && KINDS.has(String(it.kind)) && typeof it.title === 'string')
    .map((it) => without({
      kind: it.kind as TemplateItem['kind'],
      title: it.title as string,
      durationMin: typeof it.durationMin === 'number' ? it.durationMin : 0,
      description: text(it.description),
      songId: text(it.songId),
      posture: POSTURES.find((p) => p === it.posture),
      role: text(it.role),
      needs: filled(TECHNICAL_NEEDS.filter((n) => Array.isArray(it.needs) && it.needs.includes(n))),
      technicalNotes: text(it.technicalNotes),
    }))
}

export const toServiceType = (t: db.ServiceType): ServiceType => ({
  id: t.id,
  name: t.name,
  defaultTime: t.defaultTime,
  defaultWeekday: opt(t.defaultWeekday),
  category: t.category,
  template: toTemplate(t.template),
})

export const SECTION_TYPES = ['couplet', 'pre-refrain', 'refrain', 'pont', 'intro', 'fin', 'autre'] as const
const SECTION_TYPE_SET = new Set<string>(SECTION_TYPES)

/** Sections are JSON in the database: keep only well-formed ones, in order. */
export function toSections(json: unknown): SongSection[] {
  if (!Array.isArray(json)) return []
  return json
    .filter((it): it is Record<string, unknown> => typeof it === 'object' && it !== null && SECTION_TYPE_SET.has(String(it.type)) && typeof it.text === 'string')
    .map((it) => ({
      type: it.type as SongSection['type'],
      ...(Number.isInteger(it.number) && (it.number as number) > 0 && { number: it.number as number }),
      ...(Number.isInteger(it.repeat) && (it.repeat as number) > 1 && { repeat: it.repeat as number }),
      text: it.text as string,
    }))
}

export const hasText = (s: Pick<SongSection, 'text'>) => s.text.trim() !== ''

/** Links are JSON in the database: keep only well-formed ones, in order. */
export function toSongLinks(json: unknown): SongLink[] {
  if (!Array.isArray(json)) return []
  return json
    .filter((it): it is SongLink => typeof it === 'object' && it !== null && typeof it.label === 'string' && typeof it.url === 'string')
    .map(({ label, url }) => ({ label, url }))
}

export const toArrangement = (a: db.Arrangement): Arrangement => ({ id: a.id, name: a.name, key: a.key, tempo: opt(a.tempo), link: a.link, chart: a.chart })

export const toSongLyrics = (s: Pick<db.Song, 'id' | 'sections'>): SongLyrics => ({ id: s.id, sections: toSections(s.sections) })

/** Loads a song in the shape toSong expects: the default arrangement comes first. */
export const SONG_INCLUDE = { arrangements: { orderBy: [{ position: 'asc' }, { id: 'asc' }] } } satisfies db.Prisma.SongInclude

export const toSong = (s: db.Song & { arrangements: db.Arrangement[] }): FullSong => {
  const { sections } = toSongLyrics(s)
  return {
    id: s.id,
    title: s.title,
    author: s.author,
    key: s.arrangements[0]?.key ?? '',
    ccli: s.ccli,
    link: s.arrangements[0]?.link ?? '',
    links: toSongLinks(s.links),
    hasLyrics: sections.some(hasText),
    sections,
    arrangements: s.arrangements.map(toArrangement),
  }
}

/**
 * For /bootstrap, without the lyrics. Only library and planning managers learn whether a song has any.
 * `sections` stays, always empty: a tab opened before an update still reads it, and what it saves over lyrics it
 * does not have is refused (see checkPrevious).
 */
export const toSongFor = (user: AuthUser) => (s: Parameters<typeof toSong>[0]): Song & { sections: never[] } => {
  const { hasLyrics, ...song } = toSong(s)
  return { ...song, sections: [], ...((can(user, 'songs') || can(user, 'planning')) && { hasLyrics }) }
}

export const toUnavailability = (u: db.Unavailability): Unavailability => ({
  id: u.id,
  personId: u.personId,
  startDate: day(u.startDate),
  endDate: day(u.endDate),
  reason: u.reason,
})

export const PREFERENCE_INCLUDE = { serviceTypes: { select: { id: true } } } as const

export const toServicePreference = (p: db.ServicePreference & { serviceTypes: { id: string }[] }): ServicePreference => ({
  personId: p.personId,
  maxPerMonth: opt(p.maxPerMonth),
  serviceTypeIds: p.serviceTypes.map((t) => t.id),
  moments: p.moments,
  withHousehold: p.withHousehold,
})

export const toPlanItem = (it: db.PlanItem): PlanItem => ({
  id: it.id,
  kind: it.kind,
  title: it.title,
  durationMin: it.durationMin,
  description: opt(it.description),
  posture: opt(it.posture),
  role: opt(it.role),
  personId: opt(it.personId),
  leadName: opt(it.leadName),
  needs: filled(it.needs ?? []),
  technicalNotes: opt(it.technicalNotes),
  media: filled(toMedia(it.media)),
  songId: opt(it.songId),
  arrangementId: opt(it.arrangementId),
  songKey: opt(it.songKey),
})

export const toAssignment = (a: db.Assignment): Assignment => ({
  id: a.id,
  personId: a.personId,
  teamId: a.teamId,
  position: a.position,
  status: a.status,
})

const toLive = (p: db.Plan): PlanLive | undefined =>
  p.liveStartedAt && p.liveItemStartedAt
    ? { itemId: opt(p.liveItemId), startedAt: p.liveStartedAt.toISOString(), itemStartedAt: p.liveItemStartedAt.toISOString(), endedAt: p.liveEndedAt?.toISOString() }
    : undefined

export const toPlan = (p: db.Plan & { items: db.PlanItem[]; assignments: db.Assignment[] }): Plan => ({
  id: p.id,
  serviceTypeId: p.serviceTypeId,
  title: p.title,
  series: opt(p.series),
  date: p.date.toISOString(),
  moment: dayMoment(p.date),
  items: [...p.items].sort((a, b) => a.position - b.position).map(toPlanItem),
  assignments: p.assignments.map(toAssignment),
  live: toLive(p),
})

/** Members do not learn who else declined; planning managers see every answer. */
export const toPlanFor = (user: AuthUser) => (p: Parameters<typeof toPlan>[0]): Plan =>
  toPlan(can(user, 'planning') ? p : { ...p, assignments: p.assignments.filter((a) => a.status !== 'declined' || a.personId === user.personId) })

/**
 * Historical plan lists support song reports, team setup and attendance. For plans whose full
 * details are outside the member's normal visibility, only the minimum needed is returned.
 */
export const toHistoricalPlanFor = (user: AuthUser, now = new Date()) => (p: Parameters<typeof toPlan>[0]): Plan => {
  if (can(user, 'planning') || p.date >= memberPlansSince(now) || p.assignments.some((a) => a.personId === user.personId)) {
    return toPlanFor(user)(p)
  }
  const items = can(user, 'songs') ? p.items.filter((it) => it.kind === 'song').map((it) => ({ ...it, personId: null, description: null, role: null, leadName: null, needs: [], technicalNotes: null, media: [] })) : []
  return { ...toPlan({ ...p, items, assignments: [], liveStartedAt: null }), totalDurationMin: p.items.reduce((total, item) => total + item.durationMin, 0) }
}

export const toOpenPosition = (o: db.OpenPosition): OpenPosition => ({ id: o.id, planId: o.planId, teamId: o.teamId, position: o.position, seats: o.seats })

/** Prisma include to load a plan in the shape toPlan expects. */
export const PLAN_INCLUDE = { items: { orderBy: { position: 'asc' } }, assignments: true } as const

export const toGroup = (g: db.Group & { members: { personId: string }[] }): Group => ({
  id: g.id,
  name: g.name,
  category: g.category,
  description: g.description,
  leaderId: opt(g.leaderId),
  schedule: g.schedule,
  location: g.location,
  access: g.access,
  memberIds: g.members.map((m) => m.personId),
})

export const GROUP_INCLUDE = { members: { select: { personId: true }, orderBy: { joinedAt: 'asc' } } } as const

export const toGroupMessage = (m: db.GroupMessage): GroupMessage => ({
  id: m.id,
  groupId: m.groupId,
  personId: m.personId,
  text: m.text,
  sentAt: m.sentAt.toISOString(),
})

export const toJoinRequest = (r: db.GroupJoinRequest): GroupJoinRequest => ({
  id: r.id,
  groupId: r.groupId,
  personId: r.personId,
  message: r.message,
  status: r.status,
  createdAt: r.createdAt.toISOString(),
})

export const toStoredFile = ({ id, songId, groupId, name, type, size }: db.StoredFile): StoredFile => ({ id, songId: opt(songId), groupId: opt(groupId), name, type: type as StoredFile['type'], size })

export const toGroupLink = (l: db.GroupLink): GroupLink => ({ id: l.id, groupId: l.groupId, title: l.title, url: l.url, note: l.note })

export const MEETING_INCLUDE = { responses: { select: { personId: true, answer: true } }, group: { select: { leaderId: true } } } as const
type MeetingRow = db.GroupMeeting & { responses: { personId: string; answer: db.MeetingAnswer }[]; group: { leaderId: string | null } }

/** Everyone gets the totals and their own answer; only admins and the group's leader get the names. */
export const toGroupMeetingFor = (user: AuthUser) => (m: MeetingRow): GroupMeeting => {
  const start = wallClock(m.start)
  const count = (answer: db.MeetingAnswer) => m.responses.filter((r) => r.answer === answer).length
  return {
    id: m.id,
    groupId: m.groupId,
    date: start.date,
    startTime: start.time,
    endTime: wallClock(m.end).time,
    start: m.start.toISOString(),
    end: m.end.toISOString(),
    location: m.location,
    note: m.note,
    cancelled: m.cancelled,
    counts: { yes: count('yes'), no: count('no'), maybe: count('maybe') },
    myAnswer: m.responses.find((r) => r.personId === user.personId)?.answer,
    // No group: just deleted (snapshot.ts).
    ...((user.role === 'admin' || m.group?.leaderId === user.personId) && {
      responses: m.responses.map((r) => ({ personId: r.personId, answer: r.answer })),
    }),
  }
}

export const EVENT_INCLUDE = { bookings: { select: { resourceId: true, quantity: true } } } as const
type EventRow = db.CalendarEvent & { bookings: { resourceId: string; quantity: number }[] }

/** Seats taken per event, from a groupBy of registrations on (eventId, status). */
export type SeatCounts = Map<string, { confirmed: number; waitlist: number }>

export function seatCounts(rows: { eventId: string; status: db.RegistrationStatus; _sum: { seats: number | null } }[]): SeatCounts {
  const counts: SeatCounts = new Map()
  for (const r of rows) {
    const c = counts.get(r.eventId) ?? { confirmed: 0, waitlist: 0 }
    c[r.status] += r._sum.seats ?? 0
    counts.set(r.eventId, c)
  }
  return counts
}

export const toEvent = (e: EventRow, counts?: SeatCounts): CalendarEvent => ({
  id: e.id,
  title: e.title,
  category: e.category,
  start: e.start.toISOString(),
  durationMin: e.durationMin,
  location: e.location,
  description: opt(e.description),
  checkInEnabled: e.checkInEnabled,
  seriesId: opt(e.seriesId),
  bookings: e.bookings.map((b) => ({ resourceId: b.resourceId, quantity: b.quantity })),
  ...(e.registrationEnabled && {
    registration: {
      capacity: opt(e.capacity),
      deadline: e.registrationDeadline ? day(e.registrationDeadline) : undefined,
      maxPerSignup: e.maxPerSignup,
      question: e.registrationQuestion,
      confirmedSeats: counts?.get(e.id)?.confirmed ?? 0,
      waitlistSeats: counts?.get(e.id)?.waitlist ?? 0,
    },
  }),
})

export const toResource = (r: db.Resource): Resource => ({
  id: r.id,
  name: r.name,
  kind: r.kind,
  description: r.description,
  capacity: opt(r.capacity),
  quantity: r.quantity,
})

export const toRegistration = (r: db.Registration): Registration => ({
  id: r.id,
  eventId: r.eventId,
  personId: r.personId,
  seats: r.seats,
  answer: r.answer,
  status: r.status,
  createdAt: r.createdAt.toISOString(),
})

export const toCheckIn = (c: db.CheckIn): CheckIn => ({
  id: c.id,
  personId: c.personId,
  eventId: opt(c.eventId),
  eventName: c.eventName,
  date: c.date.toISOString(),
  checkedInAt: c.checkedInAt?.toISOString(),
  // Never the code itself: it would no longer prove anything.
  ...(c.childCode && { child: { leftAt: c.childLeftAt?.toISOString(), pickedUpBy: c.childPickedUpBy || undefined } }),
})

export const toHeadcount = (h: db.Headcount): Headcount => ({
  id: h.id,
  eventId: opt(h.eventId),
  planId: opt(h.planId),
  total: h.total,
  adults: opt(h.adults),
  children: opt(h.children),
})

export const toDonation = (d: db.Donation): Donation => ({
  id: d.id,
  personId: opt(d.personId),
  amount: Number(d.amount),
  fund: d.fund,
  method: d.method,
  date: d.date.toISOString(),
  recurring: d.recurring,
})

const reviewFields = (r: Pick<db.Announcement, 'status' | 'rejectionReason' | 'authorId' | 'createdAt'>): ReviewedRequest => ({
  status: r.status,
  rejectionReason: r.rejectionReason || undefined,
  authorId: opt(r.authorId),
  createdAt: r.createdAt.toISOString(),
})

export const toEventRequest = (r: db.EventRequest): EventRequest => ({
  id: r.id,
  title: r.title,
  start: r.start.toISOString(),
  durationMin: r.durationMin,
  location: r.location,
  description: r.description,
  roomId: opt(r.roomId),
  eventId: opt(r.eventId),
  ...reviewFields(r),
})

export const toAnnouncement = (a: db.Announcement): Announcement => ({
  id: a.id,
  kind: a.kind,
  eventId: opt(a.eventId),
  title: a.title,
  body: a.body,
  startDate: day(a.startDate),
  endDate: day(a.endDate),
  contact: a.contact,
  eventDate: a.eventDate ? day(a.eventDate) : undefined,
  eventTime: opt(a.eventTime),
  location: a.location,
  audience: a.audience,
  link: a.link,
  channels: a.channels,
  publishedAt: a.status === 'accepted' ? a.reviewedAt?.toISOString() : undefined,
  changedAt: a.status === 'accepted' ? a.changedAt?.toISOString() : undefined,
  ...reviewFields(a),
})

/** What a member sees of someone else's announcement: the published content, not who asked nor the review. */
export const toPublicAnnouncement = (a: db.Announcement): Announcement => ({
  ...toAnnouncement(a),
  rejectionReason: undefined,
  authorId: undefined,
  createdAt: undefined,
})

/** Full view for admins and for the author; public view otherwise. */
export const toAnnouncementFor = (user: AuthUser) => (a: db.Announcement) =>
  can(user, 'announcements') || a.authorId === user.personId ? toAnnouncement(a) : toPublicAnnouncement(a)
