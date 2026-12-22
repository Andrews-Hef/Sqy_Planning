import type { EventRequest } from '@rassemble/shared'
import type { EventRequestInput } from '../../lib/api'
import { zonedInstant } from '../../lib/churchTime'
import type { EventInput } from '../../store/useAppStore'

/** Same limits as the API (CreateEventRequestDto, MAX_PENDING). */
export const REQUEST_LIMITS = { title: 120, location: 200, description: 1000, durationMin: 24 * 60, pending: 5 } as const

/** The proposal form as typed: day and time apart, on the church's clock. */
export interface EventRequestDraft {
  title: string
  date: string // YYYY-MM-DD
  time: string // HH:mm
  durationMin: number
  location: string
  description: string
  roomId: string
}

export const EMPTY_DRAFT: EventRequestDraft = { title: '', date: '', time: '19:00', durationMin: 90, location: '', description: '', roomId: '' }

const startOf = (d: EventRequestDraft, timeZone: string) => zonedInstant(d.date, d.time, timeZone)

/** What is wrong with the form, field by field (the API checks the same rules). */
export function draftProblems(d: EventRequestDraft, timeZone: string, now = new Date()) {
  const p: Partial<Record<keyof EventRequestDraft, string>> = {}
  if (!d.title.trim()) p.title = 'Le titre est obligatoire.'
  const start = startOf(d, timeZone)
  if (!d.date) p.date = 'Choisissez la date.'
  if (!d.time) p.time = 'Choisissez l’heure.'
  if (d.date && d.time && !start) p.date = 'Date impossible.'
  if (start && new Date(start) < now) p.date = 'Cette date est déjà passée.'
  if (!Number.isInteger(d.durationMin) || d.durationMin < 1 || d.durationMin > REQUEST_LIMITS.durationMin) p.durationMin = 'Entre 1 et 1440 minutes.'
  return p
}

/** What is sent, once `draftProblems` finds nothing. */
export const draftInput = (d: EventRequestDraft, timeZone: string): EventRequestInput => ({
  title: d.title.trim(),
  start: startOf(d, timeZone) ?? '',
  durationMin: d.durationMin,
  location: d.location.trim(),
  description: d.description.trim(),
  roomId: d.roomId || undefined,
})

/** The event an admin starts from when accepting a request: the room wished for is booked, the rest is as asked. */
export const eventFromRequest = (r: EventRequest): EventInput => ({
  title: r.title,
  category: 'communaute',
  start: r.start,
  durationMin: r.durationMin,
  location: r.location,
  description: r.description || undefined,
  checkInEnabled: true,
  bookings: r.roomId ? [{ resourceId: r.roomId, quantity: 1 }] : [],
})

/** Requests to review (oldest first), then the reviewed ones (latest first). */
export function splitRequests(requests: EventRequest[]) {
  const sorted = [...requests].sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''))
  return { pending: sorted.filter((r) => r.status === 'pending'), reviewed: sorted.filter((r) => r.status !== 'pending').reverse() }
}
