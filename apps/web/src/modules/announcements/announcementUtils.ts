import type { Announcement, AnnouncementChannel, AnnouncementKind } from '@rassemble/shared'
import type { AnnouncementInput } from '../../lib/api'
import { addDays } from '../../lib/churchTime'
import { formatLongDate } from '../../lib/format'

/** Same limits as the API (CreateAnnouncementDto). */
export const LIMITS = { title: 120, body: 2000, contact: 200, location: 200, audience: 200, link: 500 } as const

export const KINDS: { id: AnnouncementKind; label: string }[] = [
  { id: 'information', label: 'Information ou demande' },
  { id: 'priere', label: 'Sujet de prière' },
]

export const CHANNELS: { id: AnnouncementChannel; label: string }[] = [
  { id: 'culte', label: 'Pendant le culte' },
  { id: 'portail', label: 'Sur le portail' },
  { id: 'site', label: 'Sur le site' },
]
export const CHANNEL_LABEL: Record<AnnouncementChannel, string> = { culte: 'Culte', portail: 'Portail', site: 'Site' }

/** What its author wrote, without the review. */
export const announcementInput = (a: Announcement): AnnouncementInput => ({
  kind: a.kind,
  eventId: a.eventId,
  title: a.title,
  body: a.body,
  startDate: a.startDate,
  endDate: a.endDate,
  contact: a.contact,
  eventDate: a.eventDate,
  eventTime: a.eventTime,
  location: a.location,
  audience: a.audience,
  link: a.link,
  channels: a.channels,
})

/**
 * The next of a series, such as the families prayed for each week: same text to change, shown as long, from the
 * day after the last one or from today. Its date is left out: it was the previous one's.
 */
export function nextOf(a: Announcement, today: string): AnnouncementInput {
  const after = addDays(a.endDate, 1)
  const startDate = after > today ? after : today
  const length = (Date.parse(a.endDate) - Date.parse(a.startDate)) / 86_400_000
  return { ...announcementInput(a), startDate, endDate: addDays(startDate, length), eventId: undefined, eventDate: undefined, eventTime: undefined }
}

/** Shown on `day`: accepted, for the portal (or another channel), first and last day included (same rule as the API). */
export const isShownOn = (a: Announcement, day: string, channel: AnnouncementChannel = 'portail') =>
  a.status === 'accepted' && a.channels.includes(channel) && a.startDate <= day && day <= a.endDate

/** For the portal: shown today, still to come, or over. Only accepted announcements of the portal. */
export function announcementsByPhase(announcements: Announcement[], day: string) {
  const date = (a: Announcement) => a.eventDate ?? a.startDate
  const all = announcements.filter((a) => a.status === 'accepted' && a.channels.includes('portail')).sort((a, b) => date(a).localeCompare(date(b)) || a.title.localeCompare(b.title, 'fr'))
  const current = all.filter((a) => isShownOn(a, day))
  // One may stop being shown a little before it takes place.
  const upcoming = all.filter((a) => a.startDate > day || (a.endDate < day && (a.eventDate ?? '') >= day))
  const past = all.filter((a) => a.endDate < day && (a.eventDate ?? '') < day).reverse()
  return { current, upcoming, past }
}

const NEWS_DAYS = 7

/** What to point out to whoever came last week: a change counts more than a first publication. */
export function newsOf(a: Pick<Announcement, 'publishedAt' | 'changedAt'>, now = Date.now()): 'new' | 'changed' | undefined {
  const recent = (iso?: string) => iso !== undefined && now - Date.parse(iso) < NEWS_DAYS * 24 * 3_600_000
  return recent(a.changedAt) ? 'changed' : recent(a.publishedAt) ? 'new' : undefined
}

/** "Dimanche 4 janvier à 12:30 · Salle 2" */
export function eventLine(a: Pick<Announcement, 'eventDate' | 'eventTime' | 'location'>) {
  const when = a.eventDate ? `${formatLongDate(a.eventDate)}${a.eventTime ? ` à ${a.eventTime}` : ''}` : ''
  return [when, a.location].filter(Boolean).join(' · ')
}

/** Only https:// links are shown as links. */
export const safeLink = (link: string) => (/^https:\/\/\S+$/i.test(link) ? link : '')

/** Plain text, ready to read during the service (short) or to paste on the website (with contact and link). */
export function announcementText(a: Announcement, target: 'culte' | 'site') {
  const lines = [a.title, '', a.body]
  const event = eventLine(a)
  if (event) lines.push('', event)
  if (a.audience) lines.push(`Pour : ${a.audience}`)
  lines.push(`Contact : ${a.contact}`)
  if (target === 'site' && safeLink(a.link)) lines.push(a.link)
  return lines.join('\n')
}

function publicText(a: Announcement) {
  const lines = [a.title, a.body]
  const event = eventLine(a)
  if (event) lines.push(event)
  if (a.audience) lines.push(`Pour : ${a.audience}`)
  return lines.join('\n')
}

/** Plain text for projection, in presentation order, without contact details or links. */
export function projectionText(announcements: Announcement[], day: string) {
  if (!day) return ''
  return announcements
    .filter((a) => isShownOn(a, day, 'culte'))
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title, 'fr'))
    .map(publicText)
    .join('\n\n')
}

/** One item per announcement, even when a period spans several days or several channels. */
export function announcementDigest(announcements: Announcement[], start: string, end: string, channel: AnnouncementChannel | '') {
  const first = (a: Announcement) => a.startDate > start ? a.startDate : start
  const matching = announcements
    .filter((a) => a.startDate <= end && a.endDate >= start && (!channel || a.channels.includes(channel)))
    .sort((a, b) => first(a).localeCompare(first(b)) || a.title.localeCompare(b.title, 'fr'))
  const pending = matching.filter((a) => a.status === 'pending')
  const accepted = matching.filter((a) => a.status === 'accepted')
  const text = accepted.map((a) => {
    const from = first(a)
    const to = a.endDate < end ? a.endDate : end
    const dates = from === to ? formatLongDate(from) : `${formatLongDate(from)} – ${formatLongDate(to)}`
    const channels = (channel ? [channel] : a.channels).map((id) => CHANNEL_LABEL[id]).join(', ')
    return [`${dates} · ${channels}`, publicText(a)].join('\n')
  }).join('\n\n')
  return { pending, count: accepted.length, text }
}
