import { useMemo } from 'react'
import { todayIn } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import type { CalendarEvent, EventCategory, Plan, RegistrationSettings, Resource } from '@rassemble/shared'

export const EVENT_CATEGORIES: Record<EventCategory, { label: string; dot: string; chip: string }> = {
  culte: { label: 'Célébration', dot: 'bg-green-500', chip: 'bg-green-50 text-green-800 border-green-200' },
  jeunes: { label: 'Jeunes', dot: 'bg-pink-500', chip: 'bg-pink-50 text-pink-800 border-pink-200' },
  priere: { label: 'Prière', dot: 'bg-indigo-500', chip: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  formation: { label: 'Formation', dot: 'bg-amber-500', chip: 'bg-amber-50 text-amber-800 border-amber-200' },
  communaute: { label: 'Vie communautaire', dot: 'bg-cyan-500', chip: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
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

/** Events + service plans, sorted by start date. Every plan is a "Célébration": its type, named by the church, has no category. */
export function calendarEntries(events: CalendarEvent[], plans: Plan[]): CalendarEntry[] {
  const fromPlans: CalendarEntry[] = plans.map((p) => ({
    id: p.id,
    kind: 'plan',
    title: p.title,
    category: 'culte',
    start: p.date,
    durationMin: p.items.reduce((n, it) => n + it.durationMin, 0),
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
  return useMemo(() => calendarEntries(events, plans), [events, plans])
}

export const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** 6×7 grid of dates covering `month`, weeks starting on Monday. */
export function monthGrid(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const offset = (first.getDay() + 6) % 7 // Monday = 0
  const start = new Date(first)
  start.setDate(first.getDate() - offset)
  return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))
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
  if (r.capacity == null) return `${r.confirmedSeats} inscrit${r.confirmedSeats > 1 ? 's' : ''}`
  const left = r.capacity - r.confirmedSeats
  if (left <= 0) return r.waitlistSeats > 0 ? `Complet · ${r.waitlistSeats} en attente` : 'Complet'
  return `${left} place${left > 1 ? 's' : ''} restante${left > 1 ? 's' : ''} sur ${r.capacity}`
}

/** Whether sign-ups are still possible today (before the deadline, a day at the church, and the start). */
export function registrationOpen(event: CalendarEvent, timeZone: string, now = new Date()): boolean {
  if (!event.registration) return false
  if (new Date(event.start) <= now) return false
  const d = event.registration.deadline
  return !d || todayIn(timeZone, now) <= d
}
