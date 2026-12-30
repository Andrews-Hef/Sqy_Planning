import { useState } from 'react'
import { cn } from '../../lib/format'
import { ChartTable } from './ChartTable'
import { axisTicks, labelStep } from './scale'

export interface Column {
  key: string
  /** Under the column. */
  label: string
  /** In the tooltip and the table. */
  title: string
  /** Null when there is no figure, which is not zero: a dash instead of a column. */
  value: number | null
  /** Same labels, in the same order, for every column. */
  details: { label: string; value: string }[]
}

interface Props {
  columns: Column[]
  caption: string
  /** Header of the first column of the table. */
  heading: string
  formatTick?: (n: number) => string
  /** The last column's figure, always written above it. */
  lastLabel?: string
  /** Dashed line across the chart. */
  reference?: { value: number; label: string }
  maxLabels?: number
}

/** Columns from zero. Single series, so one hue (the module accent) and no legend. */
export function ColumnChart({ columns, caption, heading, formatTick = String, lastLabel, reference, maxLabels = 12 }: Props) {
  const [hover, setHover] = useState<number | null>(null)
  const ticks = axisTicks(Math.max(0, ...columns.map((c) => c.value ?? 0)))
  const max = ticks[ticks.length - 1]
  const pct = (v: number) => `${(v / max) * 100}%`
  const every = labelStep(columns.length, maxLabels)

  return (
    <div>
      <div aria-hidden>
        <div className="relative flex h-64">
          {/* Y axis */}
          <div className="relative w-12 shrink-0 text-right text-xs whitespace-nowrap text-ink-soft tabular-nums">
            {ticks.map((t) => (
              <span key={t} className="absolute right-2 translate-y-1/2" style={{ bottom: pct(t) }}>
                {formatTick(t)}
              </span>
            ))}
          </div>

          <div className="relative flex-1">
            {/* Hairline grid */}
            {ticks.map((t) => (
              <div key={t} className="absolute inset-x-0 h-px bg-(--accent)/8" style={{ bottom: pct(t) }} />
            ))}
            {/* Reference line, over the columns */}
            {reference && (
              <div className="pointer-events-none absolute inset-x-0 z-10 border-t-[1.5px] border-dashed border-ink-soft/60" style={{ bottom: pct(reference.value) }}>
                <span className="absolute -top-5 left-1 rounded bg-white/90 px-1 text-[11px] text-ink-soft">{reference.label}</span>
              </div>
            )}

            <div className="absolute inset-0 flex items-end">
              {columns.map((c, i) => (
                // The whole slot is the hit target
                <div
                  key={c.key}
                  className="relative flex h-full min-w-0 flex-1 items-end justify-center"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                >
                  {c.value === null ? (
                    // Half a slot at most: over many months, joined dashes would look like a line close to zero.
                    <div className="mb-2 h-px w-1/2 max-w-1.5 bg-ink-soft" />
                  ) : (
                    <div
                      className={cn('w-5/6 max-w-6 rounded-t accent-fill transition-opacity', hover !== null && hover !== i && 'opacity-50')}
                      style={{ height: pct(c.value) }}
                    />
                  )}
                  {lastLabel && i === columns.length - 1 && hover === null && (
                    <span className="absolute text-xs font-semibold tabular-nums" style={{ bottom: `calc(${pct(c.value ?? 0)} + 4px)` }}>
                      {lastLabel}
                    </span>
                  )}
                  {hover === i && <ColumnTooltip column={c} bottom={pct(c.value ?? 0)} toLeft={i >= columns.length / 2} />}
                </div>
              ))}
            </div>
          </div>
        </div>
        {/* X axis */}
        <div className="ml-12 flex text-xs text-ink-soft">
          {columns.map((c, i) => (
            <span key={c.key} className="flex min-w-0 flex-1 justify-center pt-2 whitespace-nowrap">
              {/* More than six would touch on a phone. */}
              {i % every === 0 && <span className={cn((i / every) % 2 === 1 && columns.length / every > 6 && 'max-sm:hidden')}>{c.label}</span>}
            </span>
          ))}
        </div>
      </div>

      <ChartTable
        caption={caption}
        headers={[heading, ...(columns[0]?.details.map((d) => d.label) ?? [])]}
        rows={columns.map((c) => ({ key: c.key, cells: [c.title, ...c.details.map((d) => d.value)] }))}
      />
    </div>
  )
}

function ColumnTooltip({ column, bottom, toLeft }: { column: Column; bottom: string; toLeft: boolean }) {
  return (
    <div
      className={cn('absolute z-20 w-40 rounded-xl border border-line bg-white px-3 py-2 text-xs shadow-clay', toLeft ? 'right-1/2' : 'left-1/2')}
      style={{ bottom: `calc(${bottom} + 8px)` }}
    >
      <div className="font-semibold first-letter:uppercase">{column.title}</div>
      {column.details.map((d, i) => (
        <div key={d.label} className={cn('flex justify-between gap-2', i === 0 && 'mt-1')}>
          <span className="text-ink-soft">{d.label}</span>
          <span className={cn('tabular-nums', i === 0 && 'font-semibold')}>{d.value}</span>
        </div>
      ))}
    </div>
  )
}
