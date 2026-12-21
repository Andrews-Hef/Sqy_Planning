import { formatShortDate } from '../../lib/format'
import type { HeadcountRow } from './headcountUtils'

/** One bar per headcount, oldest first, all on the same scale starting at zero. */
export function HeadcountTrend({ rows }: { rows: HeadcountRow[] }) {
  const max = Math.max(1, ...rows.map((r) => r.headcount.total))
  return (
    <ol className="space-y-3 px-5 py-4 text-sm">
      {rows.map(({ headcount, entry }) => (
        <li key={headcount.id}>
          <div className="flex justify-between gap-3">
            <span className="min-w-0 truncate text-ink-soft">
              {formatShortDate(entry.start)} · {entry.title}
            </span>
            <span className="font-semibold tabular-nums">{headcount.total}</span>
          </div>
          <div className="mt-1 h-3" aria-hidden>
            <div className="h-full rounded-r bg-(--accent)" style={{ width: `${(headcount.total / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ol>
  )
}
