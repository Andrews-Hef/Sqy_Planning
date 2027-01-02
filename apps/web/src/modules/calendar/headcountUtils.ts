import type { Headcount, RegistrationSettings } from '@rassemble/shared'
import type { HeadcountValues } from '../../lib/api'
import { plural } from '../../lib/format'
import type { CalendarEntry } from './calendarUtils'

/** A headcount with the event or service it is about. */
export interface HeadcountRow {
  headcount: Headcount
  entry: CalendarEntry
}

const targetId = (h: Headcount) => h.eventId ?? h.planId

const latestFirst = (a: CalendarEntry, b: CalendarEntry) => b.start.localeCompare(a.start)

/** Most recent first. */
export function headcountRows(headcounts: Headcount[], entries: CalendarEntry[]): HeadcountRow[] {
  const byId = new Map(entries.map((e) => [e.id, e]))
  return headcounts
    .flatMap((headcount) => {
      const entry = byId.get(targetId(headcount) ?? '')
      return entry ? [{ headcount, entry }] : []
    })
    .sort((a, b) => latestFirst(a.entry, b.entry))
}

/** Events and services that have started and are not counted yet, most recent first. */
export function countableEntries(entries: CalendarEntry[], headcounts: Headcount[], now: Date): CalendarEntry[] {
  const counted = new Set(headcounts.map(targetId))
  return entries.filter((e) => new Date(e.start) <= now && !counted.has(e.id)).sort(latestFirst)
}

/** Which event or service a new headcount is for, as the API expects it. */
export const targetOf = (entry: CalendarEntry) => (entry.kind === 'event' ? { eventId: entry.id } : { planId: entry.id })

/** What the form holds: text fields, empty when not counted. */
export interface HeadcountDraft {
  total: string
  adults: string
  children: string
}

const toText = (n: number | undefined) => (n === undefined ? '' : String(n))
const toNumber = (text: string) => (text.trim() === '' ? undefined : Number(text))

export const draftFrom = (h?: HeadcountValues): HeadcountDraft => ({ total: toText(h?.total), adults: toText(h?.adults), children: toText(h?.children) })

/** The numbers to send, or what to correct first (same rules as the API). */
export function readDraft(draft: HeadcountDraft): { values: HeadcountValues } | { problem: string } {
  const total = toNumber(draft.total)
  const adults = toNumber(draft.adults)
  const children = toNumber(draft.children)
  if (total === undefined) return { problem: 'Indiquez le nombre total de présents.' }
  if ([total, adults ?? 0, children ?? 0].some((n) => !Number.isInteger(n) || n < 0)) return { problem: 'Utilisez des nombres entiers, sans signe.' }
  if (adults !== undefined && children !== undefined && adults + children !== total) return { problem: `Adultes et enfants font ${adults + children}, pas ${total}.` }
  if ((adults ?? 0) > total || (children ?? 0) > total) return { problem: 'Le détail dépasse le total.' }
  return { values: { total, adults, children } }
}

export const presentLabel = (total: number) => plural(total, 'présent')

/** "88 adultes · 22 enfants"; empty without detail. */
export const detailLabel = ({ adults, children }: HeadcountValues) =>
  [adults !== undefined && plural(adults, 'adulte'), children !== undefined && plural(children, 'enfant')].filter(Boolean).join(' · ')

/** Same for an event: those signed up, or waiting, are not told. */
export function registrationsNotice(r?: Pick<RegistrationSettings, 'confirmedSeats' | 'waitlistSeats'>): string {
  const seats = r ? r.confirmedSeats + r.waitlistSeats : 0
  return seats ? ` Ses inscriptions (${plural(seats, 'place')}) seront aussi supprimées, sans que les personnes soient prévenues.` : ''
}

/** Sentence added when confirming the deletion of an event or a plan: its headcount goes with it. */
export function deletionNotice(headcounts: Headcount[], entryId: string): string {
  const headcount = headcounts.find((h) => targetId(h) === entryId)
  return headcount ? ` Son comptage (${presentLabel(headcount.total)}) sera aussi supprimé.` : ''
}
