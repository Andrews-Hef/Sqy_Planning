import type { Announcement, Organization, PublicAnnouncement, PublicLink, PublicPageSettings } from '@rassemble/shared'
import type { PublicPageContent } from '../../public/PublicPageView'
import { isShownOn } from '../announcements/announcementUtils'

/** Same limits as the API (UpdatePublicPageDto). */
export const LIMITS = { intro: 2000, schedule: 1000, links: 8, label: 60, url: 500 } as const

/** Texts trimmed, rows left entirely empty dropped: what is sent to the API. */
export function cleanSettings({ links, intro, schedule, ...options }: PublicPageSettings): PublicPageSettings {
  return {
    ...options,
    intro: intro.trim(),
    schedule: schedule.trim(),
    links: links.map(({ label, url }) => ({ label: label.trim(), url: url.trim() })).filter((l) => l.label || l.url),
  }
}

/** Explains a problem before saving; the API checks it too. */
export function linkError({ label, url }: PublicLink): string | undefined {
  if (!label.trim() && !url.trim()) return undefined
  if (!/^https:\/\/[^\s/@]+\.[^\s@/]+(?:[/?#]\S*)?$/i.test(url.trim())) return 'Le lien doit être une adresse https://'
  if (!label.trim()) return 'Donnez un nom à ce lien.'
}

/** The list with the item at `index` moved one step up (-1) or down (1). */
export function moveItem<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const next = [...items]
  const [moved] = next.splice(index, 1)
  next.splice(index + direction, 0, moved)
  return next
}

/** Links carry a local key while edited, so a field keeps its focus when rows move. */
export type LinkDraft = PublicLink & { key: string }
export const newLink = (link: PublicLink = { label: '', url: '' }): LinkDraft => ({ ...link, key: crypto.randomUUID() })

/** Only the settings that changed, so another admin's change elsewhere is not overwritten. */
export function changedSettings(next: PublicPageSettings, saved: PublicPageSettings): Partial<PublicPageSettings> {
  const keys = Object.keys(next) as (keyof PublicPageSettings)[]
  return Object.fromEntries(keys.filter((k) => JSON.stringify(next[k]) !== JSON.stringify(saved[k])).map((k) => [k, next[k]]))
}

const toPublicAnnouncement = ({ title, body, eventDate, eventTime, location, audience, link }: Announcement): PublicAnnouncement => ({
  title,
  body,
  eventDate,
  eventTime,
  location,
  audience,
  link,
})

/** The page as a visitor would see it with these settings (same rules as GET /public-page). */
export function previewPage(settings: PublicPageSettings, organization: Organization, announcements: Announcement[], day: string): PublicPageContent {
  const { name, city, address, donationUrl } = organization
  const { intro, schedule, links, showDonation, showAnnouncements } = cleanSettings(settings)
  return {
    enabled: true,
    name,
    city,
    address,
    intro,
    schedule,
    links,
    ...(showDonation && donationUrl && { donationUrl }),
    ...(showAnnouncements && { announcements: announcements.filter((a) => isShownOn(a, day, 'site')).map(toPublicAnnouncement) }),
  }
}
