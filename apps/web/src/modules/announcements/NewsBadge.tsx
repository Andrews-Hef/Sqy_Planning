import type { Announcement } from '@rassemble/shared'
import { formatDayMonth } from '../../lib/format'
import { newsOf } from './announcementUtils'

/** "Nouveau" or "Modifiée le 4 janvier", for a week. */
export function NewsBadge({ announcement }: { announcement: Announcement }) {
  const news = newsOf(announcement)
  if (!news) return null
  return (
    <span className="shrink-0 rounded-full bg-(--accent)/10 px-2 py-0.5 text-xs font-semibold text-(--accent)">
      {news === 'new' ? 'Nouveau' : `Modifiée le ${formatDayMonth(announcement.changedAt!)}`}
    </span>
  )
}
