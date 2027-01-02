import type { RegistrationStatus } from '@rassemble/shared'

/** Time zone used for "today" and for times shown in error messages. */
export const APP_TIME_ZONE = process.env.APP_TIME_ZONE || 'Europe/Paris'

/** What an event or a type of plan can be, for its color and name in the calendar. */

/** Longest event allowed; also how far back we look for overlapping bookings. */
export const MAX_DURATION_MIN = 24 * 60

/** Most days an event can last, and most events one sending can sign up for: forty days of prayer fit. */
export const MAX_SERIES_DAYS = 60

/** Shared: building one costs far more than using it, and a proposal reads thousands of dates. */
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })

/** Today as YYYY-MM-DD in the church's time zone. */
export function today(now = new Date()): string {
  return dayFormat.format(now)
}

/** "sam. 21 déc." in the church's time zone; the first of the month is "1er", which Intl does not write. */
export const formatDay = (start: Date): string =>
  new Intl.DateTimeFormat('fr-FR', { timeZone: APP_TIME_ZONE, weekday: 'short', day: 'numeric', month: 'short' })
    .formatToParts(start)
    .map(({ type, value }) => (type === 'day' && value === '1' ? '1er' : value))
    .join('')

/** "sam. 21 déc., 19:30–22:00" in the church's time zone. */
export function formatSlot(start: Date, durationMin: number): string {
  const time = (d: Date) => new Intl.DateTimeFormat('fr-FR', { timeZone: APP_TIME_ZONE, hour: '2-digit', minute: '2-digit' }).format(d)
  return `${formatDay(start)}, ${time(start)}–${time(new Date(start.getTime() + durationMin * 60_000))}`
}

export interface Slot {
  start: Date
  durationMin: number
}

/** True when the two time slots share at least one minute. A zero-length event still occupies its start minute. */
export function overlaps(a: Slot, b: Slot): boolean {
  const end = (s: Slot) => s.start.getTime() + Math.max(1, s.durationMin) * 60_000
  return a.start.getTime() < end(b) && b.start.getTime() < end(a)
}

export interface ResourceInfo {
  id: string
  name: string
  kind: 'room' | 'equipment'
  quantity: number
}

export interface OtherBooking extends Slot {
  title: string
  resourceId: string
  quantity: number
}

/**
 * Why the requested bookings cannot be made on this slot (empty when they can).
 * A room holds one event at a time. Equipment: the units booked by overlapping
 * events plus the requested ones must not exceed the stock (counted conservatively,
 * as if all overlapping events happened at once).
 */
export function bookingConflicts(slot: Slot, requested: { resourceId: string; quantity: number }[], resources: ResourceInfo[], others: OtherBooking[]): string[] {
  const byId = new Map(resources.map((r) => [r.id, r]))
  const problems: string[] = []
  for (const want of requested) {
    const resource = byId.get(want.resourceId)
    if (!resource) continue
    const clashing = others.filter((o) => o.resourceId === want.resourceId && overlaps(slot, o))
    if (resource.kind === 'room') {
      const first = clashing[0]
      if (first) problems.push(`« ${resource.name} » est déjà réservée pour « ${first.title} » (${formatSlot(first.start, first.durationMin)}).`)
      continue
    }
    if (want.quantity > resource.quantity) {
      problems.push(`Il n’y a que ${resource.quantity} « ${resource.name} » en tout.`)
      continue
    }
    const used = clashing.reduce((n, o) => n + o.quantity, 0)
    const left = resource.quantity - used
    if (want.quantity > left) {
      const names = [...new Set(clashing.map((o) => `« ${o.title} »`))].join(', ')
      problems.push(`Il ne reste que ${Math.max(0, left)} « ${resource.name} » sur ce créneau (déjà pris par ${names}).`)
    }
  }
  return problems
}

/**
 * Status of a new sign-up. Without a capacity everyone is confirmed. Otherwise it is
 * confirmed only if its seats fit and nobody is already waiting (first come, first served).
 */
export function initialStatus(capacity: number | null, confirmedSeats: number, waitingCount: number, seats: number): RegistrationStatus {
  if (capacity == null) return 'confirmed'
  return waitingCount === 0 && confirmedSeats + seats <= capacity ? 'confirmed' : 'waitlist'
}

/**
 * Sign-ups to move from the waiting list to confirmed, in order of arrival.
 * Stops at the first one that does not fit, so nobody overtakes an earlier request.
 */
export function toPromote(capacity: number | null, confirmedSeats: number, waiting: { id: string; seats: number }[]): string[] {
  if (capacity == null) return waiting.map((w) => w.id)
  const ids: string[] = []
  let taken = confirmedSeats
  for (const w of waiting) {
    if (taken + w.seats > capacity) break
    taken += w.seats
    ids.push(w.id)
  }
  return ids
}

/**
 * An event as `checkPrevious` compares it: the bookings are a set, in no order, and the sign-up settings
 * leave out the seats already taken, which change with every sign-up. `event` may come from the request.
 */
export function eventFields(event: object): object {
  const { bookings, registration, ...rest } = event as { bookings?: unknown; registration?: Partial<Record<'capacity' | 'deadline' | 'maxPerSignup' | 'question', unknown>> | null }
  const resourceOf = (booking: unknown) => String((booking as { resourceId?: unknown } | null)?.resourceId)
  return {
    ...rest,
    ...(bookings !== undefined && { bookings: Array.isArray(bookings) ? [...bookings].sort((a, b) => resourceOf(a).localeCompare(resourceOf(b))) : bookings }),
    ...(registration !== undefined && {
      registration: registration && { capacity: registration.capacity ?? null, deadline: registration.deadline ?? null, maxPerSignup: registration.maxPerSignup, question: registration.question },
    }),
  }
}
