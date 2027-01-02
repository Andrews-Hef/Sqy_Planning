import type { PublicAnnouncement } from '@rassemble/shared'
import { CalendarDays, ExternalLink, Phone, Users, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { eventLine, safeLink } from './announcementUtils'

/**
 * Title, text and details of an announcement, for the portal and the public page (which has no contact).
 * Text is rendered as plain text (React escapes it), line breaks kept.
 */
export function AnnouncementContent({ announcement: a, badge }: { announcement: PublicAnnouncement & { contact?: string }; badge?: ReactNode }) {
  return (
    <>
      <div className="flex flex-wrap items-start gap-2">
        <h3 className="min-w-0 flex-1 font-semibold break-words">{a.title}</h3>
        {badge}
      </div>
      <p className="mt-1 text-sm break-words whitespace-pre-line">{a.body}</p>
      <AnnouncementDetails announcement={a} event={eventLine(a)} />
    </>
  )
}

/** When and where (`event`), for whom, whom to ask, and the link: nothing without any. */
export function AnnouncementDetails({ announcement: a, event }: { announcement: PublicAnnouncement & { contact?: string }; event?: string }) {
  const link = safeLink(a.link)
  return (
    <ul className="mt-3 space-y-1 text-sm text-ink-soft empty:hidden">
      {event && <Detail icon={CalendarDays}>{event}</Detail>}
      {a.audience && <Detail icon={Users}>{a.audience}</Detail>}
      {a.contact && <Detail icon={Phone}>Contact : {a.contact}</Detail>}
      {link && (
        <Detail icon={ExternalLink}>
          <a href={link} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-(--accent) hover:underline">
            {link}
          </a>
        </Detail>
      )}
    </ul>
  )
}

function Detail({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <li className="flex items-start gap-1.5">
      <Icon className="mt-0.5 size-3.5 shrink-0" /> <span className="min-w-0 break-words">{children}</span>
    </li>
  )
}
