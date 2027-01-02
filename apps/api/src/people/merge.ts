/** Fusion de deux fiches : règles pures. La lecture et l'écriture en base sont dans merge-relations.ts. */
import { isDeepStrictEqual } from 'node:util'
import type { AssignmentStatus, DayMoment, GroupJoinRequest, MeetingAnswer, MergeChoices, MergeSource, RegistrationStatus } from '@rassemble/shared'
import type { Person } from '../generated/prisma/client'
import { DAY_MOMENTS } from '../services/rules'

/** Longest follow-up notes accepted on a fiche. */
export const NOTES_MAX = 2000

/** `kept` stays, `absorbed` disappears. */
export type MergeIds = Record<MergeSource, string>

/** Notes of both fiches, one after the other; the same text is not repeated. */
function joinNotes(kept: string | null, absorbed: string | null) {
  const texts = [kept, absorbed].flatMap((n) => n?.trim() || [])
  return [...new Set(texts)].join('\n\n') || null
}

/** Columns of the kept fiche after the merge. */
export function mergedFields(kept: Person, absorbed: Person, choices: MergeChoices): Omit<Person, 'id'> {
  const from = { kept, absorbed }
  return {
    firstName: from[choices.firstName].firstName,
    lastName: from[choices.lastName].lastName,
    gender: from[choices.gender].gender,
    email: from[choices.email].email,
    phone: from[choices.phone].phone,
    address: from[choices.address].address,
    city: from[choices.city].city,
    birthdate: from[choices.birthdate].birthdate,
    status: from[choices.status].status,
    joinedAt: from[choices.joinedAt].joinedAt,
    keptSince: kept.keptSince > absorbed.keptSince ? kept.keptSince : absorbed.keptSince,
    tags: choices.tags === 'both' ? [...new Set([...kept.tags, ...absorbed.tags])] : from[choices.tags].tags,
    notes: choices.notes === 'both' ? joinNotes(kept.notes, absorbed.notes) : from[choices.notes].notes,
  }
}

export interface Pair<T> {
  key: string
  kept: T
  absorbed: T
}

/**
 * Rows the database allows only once per person (same group, same event…).
 * `pairs`: on both fiches, to be reduced to one. `alone`: on the absorbed fiche only, to be moved.
 * A null key never conflicts.
 */
export function pairRows<T extends { personId: string }>(rows: T[], ids: MergeIds, keyOf: (row: T) => string | null) {
  const keptByKey = new Map(rows.filter((r) => r.personId === ids.kept).map((r) => [keyOf(r), r]))
  const pairs: Pair<T>[] = []
  const alone: T[] = []
  for (const absorbed of rows.filter((r) => r.personId === ids.absorbed)) {
    const key = keyOf(absorbed)
    const kept = key === null ? undefined : keptByKey.get(key)
    if (key !== null && kept) pairs.push({ key, kept, absorbed })
    else alone.push(absorbed)
  }
  return { pairs, alone }
}

/** A confirmed answer wins, then any answer over none. */
export function combineAnswers(a: AssignmentStatus, b: AssignmentStatus): AssignmentStatus {
  if (a === 'confirmed' || b === 'confirmed') return 'confirmed'
  return a === 'declined' || b === 'declined' ? 'declined' : 'pending'
}

/** Two answers to the same group meeting: being present wins, otherwise the latest one. */
export function latestOrPresent<T extends { answer: MeetingAnswer; updatedAt: Date }>(kept: T, absorbed: T): T {
  return [kept, absorbed].find((r) => r.answer === 'yes') ?? latest(kept, absorbed)
}

export const latest = <T extends { updatedAt: Date }>(kept: T, absorbed: T): T => (kept.updatedAt >= absorbed.updatedAt ? kept : absorbed)

/** Two requests to join the same group: the one still waiting wins, otherwise the latest one. */
export function pendingOrLatest<T extends { status: GroupJoinRequest['status']; createdAt: Date }>(kept: T, absorbed: T): T {
  return [kept, absorbed].find((r) => r.status === 'pending') ?? (kept.createdAt >= absorbed.createdAt ? kept : absorbed)
}

interface Preference {
  maxPerMonth: number | null
  serviceTypes: { id: string }[]
  moments: DayMoment[]
  withHousehold: boolean
}

/** Preferences of both fiches: the lower limit, so neither wish is exceeded, every preferred type and part of the day, and serving with the household if either wished it. */
export function combinePreferences(a: Preference, b: Preference): Preference {
  const limits = [a.maxPerMonth, b.maxPerMonth].filter((n) => n !== null)
  const typeIds = new Set([...a.serviceTypes, ...b.serviceTypes].map((t) => t.id))
  return {
    maxPerMonth: limits.length ? Math.min(...limits) : null,
    serviceTypes: [...typeIds].map((id) => ({ id })),
    moments: DAY_MOMENTS.filter((m) => a.moments.includes(m) || b.moments.includes(m)),
    withHousehold: a.withHousehold || b.withHousehold,
  }
}

/**
 * Custom fields filled in on both fiches. `absorbed`: those where the other fiche's value replaces the kept one.
 * `undecided`: values that differ, without the admin having said which one stays.
 */
export function settleValues<T>(pairs: Pair<T>[], valueOf: (row: T) => unknown, choices: ReadonlyMap<string, MergeSource>) {
  const differing = pairs.filter((p) => !isDeepStrictEqual(valueOf(p.kept), valueOf(p.absorbed))).map((p) => p.key)
  return { absorbed: differing.filter((key) => choices.get(key) === 'absorbed'), undecided: differing.filter((key) => !choices.has(key)) }
}

export const earliest = (a: Date, b: Date) => (a <= b ? a : b)

/** When the person arrived: the first time recorded, if any. */
export const earliestArrival = (a: Date | null, b: Date | null) => (a && b ? earliest(a, b) : (a ?? b))

interface SignUp {
  seats: number
  answer: string
  status: RegistrationStatus
  createdAt: Date
}

/**
 * One sign-up out of two for the same event. The confirmed one wins, with its own seats: those
 * of the waiting list were never granted. With the same status, the larger number of seats is
 * kept (each already counts the person), so the event is never overbooked. No answer is lost.
 */
export function combineSignUps(a: SignUp, b: SignUp): SignUp {
  const granted = [a, b].filter((s) => s.status === 'confirmed')
  const counted = granted.length ? granted : [a, b]
  return {
    seats: Math.max(...counted.map((s) => s.seats)),
    answer: [...new Set([a.answer.trim(), b.answer.trim()].filter(Boolean))].join(' / '),
    status: granted.length ? 'confirmed' : 'waitlist',
    createdAt: earliest(a.createdAt, b.createdAt),
  }
}
