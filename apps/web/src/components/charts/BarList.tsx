import { formatPercent } from '../../lib/format'
import { ChartTable } from './ChartTable'

export interface BarRow {
  key: string
  label: string
  value: number
  /** Part of the whole, between 0 and 1. */
  share: number
}

interface Props {
  rows: BarRow[]
  caption: string
  /** Headers of the table: the rows, then their value. */
  headings: [string, string]
  formatValue?: (n: number) => string
  /** Value of a full bar; by default, the largest one. */
  max?: number
}

/** Horizontal bars named by their label, so a single hue is enough (identity never relies on colour). */
export function BarList({ rows, caption, headings, formatValue = String, max = Math.max(...rows.map((r) => r.value)) }: Props) {
  return (
    <>
      <ul className="space-y-3" aria-hidden>
        {rows.map((r) => (
          <li key={r.key}>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
              <span>{r.label}</span>
              <span className="text-xs text-ink-soft tabular-nums">{formatPercent(r.share)}</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="h-3 flex-1">
                <div className="h-full rounded-r bg-(--accent)" style={{ width: `${(r.value / Math.max(max, 1)) * 100}%` }} />
              </div>
              <span className="w-20 text-right text-sm font-semibold tabular-nums">{formatValue(r.value)}</span>
            </div>
          </li>
        ))}
      </ul>
      <ChartTable caption={caption} headers={[...headings, 'Part']} rows={rows.map((r) => ({ key: r.key, cells: [r.label, formatValue(r.value), formatPercent(r.share)] }))} />
    </>
  )
}
