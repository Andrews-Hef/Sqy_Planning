import type { Announcement } from '@rassemble/shared'
import type { ReactNode } from 'react'
import { RejectionReason, RequestStatusBadge } from '../../components/requests/RequestStatus'
import { Card } from '../../components/ui/Card'
import { formatShortDate } from '../../lib/format'
import { NewsBadge } from './NewsBadge'
import { AnnouncementContent } from './AnnouncementContent'
import { CHANNEL_LABEL } from './announcementUtils'

/** One announcement, with its review status and actions when asked for. */
export function AnnouncementCard({
  announcement: a,
  showStatus = false,
  showChannels = false,
  showNews = false,
  meta,
  children,
}: {
  announcement: Announcement
  showStatus?: boolean
  showChannels?: boolean
  showNews?: boolean
  meta?: ReactNode
  children?: ReactNode
}) {
  return (
    <Card className="p-4">
      <AnnouncementContent announcement={a} badge={showStatus ? <RequestStatusBadge status={a.status} /> : showNews && <NewsBadge announcement={a} />} />
      {(showChannels || meta) && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-soft">
          {showChannels && (
            <span>
              Diffusion du {formatShortDate(a.startDate)} au {formatShortDate(a.endDate)} · {a.channels.map((c) => CHANNEL_LABEL[c]).join(', ')}
            </span>
          )}
          {meta}
        </div>
      )}
      <RejectionReason request={a} />
      {children && <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">{children}</div>}
    </Card>
  )
}
