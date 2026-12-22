import { Link } from 'react-router-dom'
import { Card, CardHeader } from '../../components/ui/Card'
import { formatDateYear } from '../../lib/format'
import { dayIso } from '../announcements/announcementUtils'
import type { ReportRow } from './songReport'

/** One part of the report: its songs, how many times each was sung, and when. Nothing when it is empty. */
export function SongReportList({ title, subtitle, rows }: { title: string; subtitle?: string; rows: ReportRow[] }) {
  if (rows.length === 0) return null
  return (
    <Card>
      <CardHeader title={`${title} (${rows.length})`} subtitle={subtitle} />
      <ul className="divide-y divide-line text-sm">
        {rows.map((row) => (
          <li key={row.id} className="flex items-start justify-between gap-4 px-5 py-3">
            <div className="min-w-0 break-words">
              <h3 className="font-medium">{row.title}</h3>
              <p className="text-ink-soft">{[row.author, row.ccli && `CCLI ${row.ccli}`].filter(Boolean).join(' · ')}</p>
              <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-ink-soft">
                {row.dates.map((d) => (
                  <li key={d.planId}>
                    <Link to={`/services/plans/${d.planId}`} className="hover:underline">
                      {formatDateYear(dayIso(d.day))}
                    </Link>
                    {d.count > 1 && ` (${d.count}×)`}
                  </li>
                ))}
              </ul>
            </div>
            <span className="shrink-0 font-medium tabular-nums">{row.dates.length} fois</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}
