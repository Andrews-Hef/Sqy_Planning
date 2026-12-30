import type { Announcement, Organization, PublicAnnouncement, PublicPageSettings } from '@rassemble/shared'
import { cleanLinks } from '../../lib/links'
import type { PublicPageContent } from '../../public/PublicPageView'
import { isShownOn } from '../announcements/announcementUtils'

/** Same limits as the API (UpdatePublicPageDto). */
export const LIMITS = { intro: 2000, schedule: 1000, links: 8 } as const

/** Texts trimmed, rows left entirely empty dropped: what is sent to the API. */
export function cleanSettings({ links, intro, schedule, ...options }: PublicPageSettings): PublicPageSettings {
  return {
    ...options,
    intro: intro.trim(),
    schedule: schedule.trim(),
    links: cleanLinks(links),
  }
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
