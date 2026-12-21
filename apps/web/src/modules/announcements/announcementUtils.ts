import type { Announcement, AnnouncementChannel, AnnouncementStatus } from '@rassemble/shared'
import { formatLongDate } from '../../lib/format'

/** Same limits as the API (CreateAnnouncementDto). */
export const LIMITS = { title: 120, body: 2000, contact: 200, location: 200, audience: 200, link: 500, reason: 500 } as const

export const CHANNELS: { id: AnnouncementChannel; label: string }[] = [
  { id: 'culte', label: 'Pendant le culte' },
  { id: 'portail', label: 'Sur le portail' },
  { id: 'site', label: 'Sur le site' },
]
export const CHANNEL_LABEL: Record<AnnouncementChannel, string> = { culte: 'Culte', portail: 'Portail', site: 'Site' }

export const STATUS_LABEL: Record<AnnouncementStatus, string> = { pending: 'Reçue', accepted: 'Acceptée', rejected: 'Refusée' }
export const STATUS_TONE = { pending: 'amber', accepted: 'green', rejected: 'red' } as const

/** Today as YYYY-MM-DD on this device. */
export const localToday = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Shown on `day`: accepted, for the portal (or another channel), first and last day included (same rule as the API). */
export const isShownOn = (a: Announcement, day: string, channel: AnnouncementChannel = 'portail') =>
  a.status === 'accepted' && a.channels.includes(channel) && a.startDate <= day && day <= a.endDate

/** A YYYY-MM-DD day read at noon, so the time zone never shifts it. */
export const dayIso = (d: string) => `${d}T12:00:00`

/** "Dimanche 4 janvier à 12:30 · Salle 2" */
export function eventLine(a: Pick<Announcement, 'eventDate' | 'eventTime' | 'location'>) {
  const when = a.eventDate ? `${formatLongDate(dayIso(a.eventDate))}${a.eventTime ? ` à ${a.eventTime}` : ''}` : ''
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
