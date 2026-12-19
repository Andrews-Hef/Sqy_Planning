import { useMemo } from 'react'
import { useAppStore } from '../../store/useAppStore'
import type { EventCategory } from '@rassemble/shared'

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
  location: string
  description?: string
  checkInEnabled: boolean
}

/** Events + service plans, sorted by start date. */
export function useCalendarEntries(): CalendarEntry[] {
  const events = useAppStore((s) => s.events)
  const plans = useAppStore((s) => s.plans)
  return useMemo(() => {
    const fromPlans: CalendarEntry[] = plans.map((p) => ({
      id: p.id,
      kind: 'plan',
      title: p.title,
      category: p.serviceTypeId === 'st-priere' ? 'priere' : 'culte',
      start: p.date,
      durationMin: p.items.reduce((n, it) => n + it.durationMin, 0),
      location: 'Auditorium',
      description: p.series,
      checkInEnabled: true,
    }))
    const fromEvents: CalendarEntry[] = events.map((e) => ({ ...e, kind: 'event' }))
    return [...fromPlans, ...fromEvents].sort((a, b) => a.start.localeCompare(b.start))
  }, [events, plans])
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
