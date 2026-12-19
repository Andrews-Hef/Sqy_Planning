/**
 * Conversion des lignes Prisma vers les types partagés (@rassemble/shared) :
 * dates → chaînes ISO, Decimal → number, null → champ absent.
 */
import type {
  Assignment,
  CalendarEvent,
  CheckIn,
  Donation,
  Group,
  GroupMessage,
  Person,
  Plan,
  PlanItem,
  ServiceType,
  Team,
} from '@rassemble/shared'
import type * as db from '../generated/prisma/client'

const day = (d: Date) => d.toISOString().slice(0, 10)
const opt = <T>(v: T | null): T | undefined => (v === null ? undefined : v)

export const toPerson = (p: db.Person): Person => ({
  id: p.id,
  firstName: p.firstName,
  lastName: p.lastName,
  gender: p.gender,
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

/** What a member may see of someone else: name and status, no contact details. */
export const toPublicPerson = (p: db.Person): Person => ({
  ...toPerson(p),
  email: '',
  phone: '',
  address: '',
  city: '',
  birthdate: undefined,
  notes: undefined,
})

export const toTeam = (t: db.Team): Team => ({ id: t.id, name: t.name, tag: t.tag, positions: t.positions })

export const toServiceType = (t: db.ServiceType): ServiceType => ({ id: t.id, name: t.name, defaultTime: t.defaultTime })

export const toPlanItem = (it: db.PlanItem): PlanItem => ({
  id: it.id,
  kind: it.kind,
  title: it.title,
  durationMin: it.durationMin,
  description: opt(it.description),
  personId: opt(it.personId),
})

export const toAssignment = (a: db.Assignment): Assignment => ({
  id: a.id,
  personId: a.personId,
  teamId: a.teamId,
  position: a.position,
  status: a.status,
})

export const toPlan = (p: db.Plan & { items: db.PlanItem[]; assignments: db.Assignment[] }): Plan => ({
  id: p.id,
  serviceTypeId: p.serviceTypeId,
  title: p.title,
  series: opt(p.series),
  date: p.date.toISOString(),
  items: [...p.items].sort((a, b) => a.position - b.position).map(toPlanItem),
  assignments: p.assignments.map(toAssignment),
})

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

export const toEvent = (e: db.CalendarEvent): CalendarEvent => ({
  id: e.id,
  title: e.title,
  category: e.category,
  start: e.start.toISOString(),
  durationMin: e.durationMin,
  location: e.location,
  description: opt(e.description),
  checkInEnabled: e.checkInEnabled,
})

export const toCheckIn = (c: db.CheckIn): CheckIn => ({
  id: c.id,
  personId: c.personId,
  eventId: opt(c.eventId),
  eventName: c.eventName,
  date: c.date.toISOString(),
  checkedInAt: c.checkedInAt?.toISOString(),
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
