import { useMemo } from 'react'
import { addDays, addMonths, dayFormatter, mondayOf, todayIn } from '../../lib/churchTime'
import { plural } from '../../lib/format'
import type { EventInput } from '../../store/calendar'
import { useAppStore } from '../../store/useAppStore'
import type { CalendarEvent, EventCategory, Plan, RegistrationSettings, Resource, ServiceType } from '@rassemble/shared'

/** Violet, the colour of Célébrations, for a service. Bright green, amber and red are kept for answers. */
export const EVENT_CATEGORIES: Record<EventCategory, { label: string; dot: string; chip: string }> = {
  culte: { label: 'Célébration', dot: 'bg-violet-600', chip: 'bg-violet-50 text-violet-800 border-violet-200' },
  jeunes: { label: 'Jeunes', dot: 'bg-pink-500', chip: 'bg-pink-50 text-pink-800 border-pink-200' },
  priere: { label: 'Prière', dot: 'bg-blue-500', chip: 'bg-blue-50 text-blue-800 border-blue-200' },
  formation: { label: 'Formation', dot: 'bg-orange-500', chip: 'bg-orange-50 text-orange-800 border-orange-200' },
  communaute: { label: 'Vie communautaire', dot: 'bg-teal-500', chip: 'bg-teal-50 text-teal-800 border-teal-200' },
}

/** What the form of an event edits: the seats taken change with every sign-up, and are nobody's input. */
export function toEventInput({ id: _id, registration, ...event }: CalendarEvent): EventInput {
  if (!registration) return { ...event, registration: undefined }
  const { capacity, deadline, maxPerSignup, question } = registration
  return { ...event, registration: { capacity, deadline, maxPerSignup, question } }
}

/** A calendar event or a service plan, shown the same way in the calendar. */
export interface CalendarEntry {
  id: string
  kind: 'event' | 'plan'
  title: string
  category: EventCategory
  start: string
  durationMin: number
  /** Empty for a plan: it has no place of its own and books no room. */
  location: string
  description?: string
  checkInEnabled: boolean
}

/** Events + service plans, sorted by start date. A plan has the category of its type. */
export function calendarEntries(events: CalendarEvent[], plans: Plan[], serviceTypes: ServiceType[]): CalendarEntry[] {
  const categories = new Map(serviceTypes.map((t) => [t.id, t.category]))
  const fromPlans: CalendarEntry[] = plans.map((p) => ({
    id: p.id,
    kind: 'plan',
    title: p.title,
    category: categories.get(p.serviceTypeId) ?? 'culte',
    start: p.date,
    durationMin: p.totalDurationMin ?? p.items.reduce((n, it) => n + it.durationMin, 0),
    location: '',
    description: p.series,
    checkInEnabled: true,
  }))
  const fromEvents: CalendarEntry[] = events.map((e) => ({ ...e, kind: 'event' }))
  return [...fromPlans, ...fromEvents].sort((a, b) => a.start.localeCompare(b.start))
}

export function useCalendarEntries(): CalendarEntry[] {
  const events = useAppStore((s) => s.events)
  const plans = useAppStore((s) => s.plans)
  const serviceTypes = useAppStore((s) => s.serviceTypes)
  return useMemo(() => calendarEntries(events, plans, serviceTypes), [events, plans, serviceTypes])
}

/** 6×7 grid of days (YYYY-MM-DD) covering the month of `day`, weeks starting on Monday. */
export function monthGrid(day: string): string[] {
  const start = mondayOf(addMonths(day, 0))
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}

/** Entries by day (YYYY-MM-DD) at the church. */
export function entriesByDay(entries: CalendarEntry[], timeZone: string): Map<string, CalendarEntry[]> {
  const dayOf = dayFormatter(timeZone)
  const map = new Map<string, CalendarEntry[]>()
  for (const e of entries) {
    const day = dayOf(e.start)
    map.set(day, [...(map.get(day) ?? []), e])
  }
  return map
}

/** End of an event; a zero-length event still occupies its first minute. */
const endOf = (start: string, durationMin: number) => new Date(start).getTime() + Math.max(1, durationMin) * 60_000

/** True when the two slots share at least one minute (same rule as the API). */
export function overlaps(a: { start: string; durationMin: number }, b: { start: string; durationMin: number }) {
  return new Date(a.start).getTime() < endOf(b.start, b.durationMin) && new Date(b.start).getTime() < endOf(a.start, a.durationMin)
}

export interface Availability {
  /** Units still free on the slot (a room: 1 or 0). */
  free: number
  /** Other events holding the resource on the slot. */
  takenBy: CalendarEvent[]
}

/** What is left of a room or piece of equipment on a slot, ignoring the event being edited. */
export function availability(resource: Resource, slot: { start: string; durationMin: number }, events: CalendarEvent[], exceptEventId?: string): Availability {
  const takenBy = events.filter((e) => e.id !== exceptEventId && e.bookings.some((b) => b.resourceId === resource.id) && overlaps(slot, e))
  const used = takenBy.reduce((n, e) => n + (e.bookings.find((b) => b.resourceId === resource.id)?.quantity ?? 0), 0)
  return { free: Math.max(0, resource.quantity - used), takenBy }
}

/** "12 places restantes", "Complet", "Illimité"… for an event's sign-ups. */
export function seatsLabel(r: RegistrationSettings): string {
  if (r.capacity == null) return plural(r.confirmedSeats, 'inscrit')
  const left = r.capacity - r.confirmedSeats
  if (left <= 0) return r.waitlistSeats > 0 ? `Complet · ${r.waitlistSeats} en attente` : 'Complet'
  return `${plural(left, 'place restante', 'places restantes')} sur ${r.capacity}`
}

/** Whether sign-ups are still possible today (before the deadline, a day at the church, and the start). */
export function registrationOpen(event: CalendarEvent, timeZone: string, now = new Date()): boolean {
  if (!event.registration) return false
  if (new Date(event.start) <= now) return false
  const d = event.registration.deadline
  return !d || todayIn(timeZone, now) <= d
}
