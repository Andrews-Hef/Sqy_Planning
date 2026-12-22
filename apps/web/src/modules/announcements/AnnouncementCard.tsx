import type { Announcement } from '@rassemble/shared'
import type { ReactNode } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { formatShortDate } from '../../lib/format'
import { AnnouncementContent } from './AnnouncementContent'
import { CHANNEL_LABEL, STATUS_LABEL, STATUS_TONE, dayIso } from './announcementUtils'

/** One announcement, with its review status and actions when asked for. */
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
  return (
    <Card className="p-4">
      <AnnouncementContent announcement={a} badge={showStatus && <Badge tone={STATUS_TONE[a.status]}>{STATUS_LABEL[a.status]}</Badge>} />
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
