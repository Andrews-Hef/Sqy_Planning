import type { Announcement, CalendarEvent } from '@rassemble/shared'
import { wallClock } from '../lib/churchTime'
import { formatTime } from '../lib/format'
import { announcementsByPhase } from '../modules/announcements/announcementUtils'

/** One thing to know: an announcement, an event, or both at once when the announcement is about the event. */
export interface NewsItem {
  id: string
  announcement?: Announcement
  event?: CalendarEvent
  /** The days still to come of an event that lasts several ones, `event` being the first. */
  days?: CalendarEvent[]
}

export const NEWS_TOPICS = [
  { id: 'all', label: 'Tout' },
  { id: 'events', label: 'Événements' },
  { id: 'infos', label: 'Infos' },
  { id: 'prayer', label: 'Prière' },
] as const
export type NewsTopic = (typeof NEWS_TOPICS)[number]['id']

/** Every day at the same time. */
export const sameTimes = (days: CalendarEvent[]) => days.every((d) => formatTime(d.start) === formatTime(days[0].start) && d.durationMin === days[0].durationMin)

/** Still to take place, or taking place. */
const notOver = (e: CalendarEvent, now: number) => Date.parse(e.start) + e.durationMin * 60_000 > now

/**
 * What members are told. `infos`: what has no date, shown now or soon. `dated`: what takes place, in order. An
 * event announced appears once. Services are not events: nobody signs up, they are shown apart.
 */
export function newsItems(announcements: Announcement[], events: CalendarEvent[], timeZone: string, now = Date.now()): { infos: NewsItem[]; dated: NewsItem[] } {
  const { date: today } = wallClock(now, timeZone)
  const { current, upcoming } = announcementsByPhase(announcements, today)
  // All the days of an event are one thing to know.
  const seriesOf = new Map(events.map((e) => [e.id, e.seriesId ?? e.id]))
  const toCome = new Map<string, CalendarEvent[]>()
  for (const e of events.filter((e) => notOver(e, now))) toCome.set(e.seriesId ?? e.id, [...(toCome.get(e.seriesId ?? e.id) ?? []), e])
  // The last one wins: the most recent of those about the same event.
  const about = new Map([...current].sort((a, b) => a.startDate.localeCompare(b.startDate)).flatMap((a) => (a.eventId ? [[seriesOf.get(a.eventId), a] as const] : [])))
  // One about an event comes with it, and leaves with it.
  const alone = [...current, ...upcoming].filter((a) => !a.eventId)
  const takesPlace = (a: Announcement) => a.eventDate !== undefined && a.eventDate >= today

  const dated = [
    ...[...toCome].map(([series, unordered]) => {
      const days = [...unordered].sort((a, b) => a.start.localeCompare(b.start))
      const [event] = days
      const { date, time } = wallClock(event.start, timeZone)
      return { at: `${date} ${time}`, item: { id: event.id, event, announcement: about.get(series), ...(days.length > 1 && { days }) } }
    }),
    ...alone.filter(takesPlace).map((announcement) => ({ at: `${announcement.eventDate} ${announcement.eventTime ?? ''}`, item: { id: announcement.id, announcement } })),
  ]
  return {
    infos: alone.filter((a) => !takesPlace(a)).map((announcement) => ({ id: announcement.id, announcement })),
    dated: dated.sort((a, b) => a.at.localeCompare(b.at)).map(({ item }) => item),
  }
}

/** A prayer evening is both an event and about prayer. */
export function isAbout(topic: NewsTopic, { announcement, event }: NewsItem): boolean {
  const prayer = announcement?.kind === 'priere' || event?.category === 'priere'
  if (topic === 'events') return !!event || (!!announcement?.eventDate && !prayer)
  if (topic === 'infos') return !event && !announcement?.eventDate && !prayer
  return topic === 'all' || prayer
}
