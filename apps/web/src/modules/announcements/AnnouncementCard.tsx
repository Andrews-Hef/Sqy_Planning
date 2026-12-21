import type { Announcement } from '@rassemble/shared'
import { CalendarDays, ExternalLink, Phone, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { formatShortDate } from '../../lib/format'
import { CHANNEL_LABEL, STATUS_LABEL, STATUS_TONE, dayIso, eventLine, safeLink } from './announcementUtils'

/** One announcement. Text is rendered as plain text (React escapes it), line breaks kept. */
export function AnnouncementCard({
  announcement: a,
  showStatus = false,
  showChannels = false,
  meta,
  children,
}: {
  announcement: Announcement
  showStatus?: boolean
  showChannels?: boolean
  meta?: ReactNode
  children?: ReactNode
}) {
  const event = eventLine(a)
  const link = safeLink(a.link)
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start gap-2">
        <h3 className="min-w-0 flex-1 font-semibold break-words">{a.title}</h3>
        {showStatus && <Badge tone={STATUS_TONE[a.status]}>{STATUS_LABEL[a.status]}</Badge>}
      </div>
      <p className="mt-1 text-sm break-words whitespace-pre-line">{a.body}</p>
      <ul className="mt-3 space-y-1 text-sm text-ink-soft">
        {event && (
          <li className="flex items-start gap-1.5">
            <CalendarDays className="mt-0.5 size-3.5 shrink-0" /> <span className="break-words">{event}</span>
          </li>
        )}
        {a.audience && (
          <li className="flex items-start gap-1.5">
            <Users className="mt-0.5 size-3.5 shrink-0" /> <span className="break-words">{a.audience}</span>
          </li>
        )}
        <li className="flex items-start gap-1.5">
          <Phone className="mt-0.5 size-3.5 shrink-0" /> <span className="break-words">Contact : {a.contact}</span>
        </li>
        {link && (
          <li className="flex items-start gap-1.5">
            <ExternalLink className="mt-0.5 size-3.5 shrink-0" />
            <a href={link} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-(--accent) hover:underline">
              {link}
            </a>
          </li>
        )}
      </ul>
      {(showChannels || meta) && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-soft">
          {showChannels && (
            <span>
              Diffusion du {formatShortDate(dayIso(a.startDate))} au {formatShortDate(dayIso(a.endDate))} · {a.channels.map((c) => CHANNEL_LABEL[c]).join(', ')}
            </span>
          )}
          {meta}
        </div>
      )}
      {a.status === 'rejected' && a.rejectionReason && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 break-words">
          <span className="font-semibold">Motif du refus :</span> {a.rejectionReason}
        </p>
      )}
      {children && <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">{children}</div>}
    </Card>
  )
}
