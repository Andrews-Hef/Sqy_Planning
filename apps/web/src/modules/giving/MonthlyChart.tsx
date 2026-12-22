import { useMemo, useState } from 'react'
import { cn, formatEuro } from '../../lib/format'
import type { Donation } from '@rassemble/shared'
import { monthKey } from './givingMeta'

const monthShort = new Intl.DateTimeFormat('fr-FR', { month: 'short' })
const monthLong = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' })

/** Clean tick step (1, 2 or 5 × 10^k) giving about four intervals. */
function niceStep(max: number) {
  const raw = Math.max(max, 1) / 4
  const pow = 10 ** Math.floor(Math.log10(raw))
  const m = raw / pow
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * pow
}

const kilo = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const compact = (n: number) => (n >= 1000 ? `${kilo.format(n / 1000)} k€` : `${n} €`)

/**
 * Column chart of the last 12 months. Single series, so one hue (the module
 * accent) and no legend; dashed reference line for the monthly average.
 */
export function MonthlyChart({ donations }: { donations: Donation[] }) {
  const [hover, setHover] = useState<number | null>(null)

  const months = useMemo(() => {
    const now = new Date()
    const list = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1)
      return { date: d, key: monthKey(d), total: 0, count: 0 }
    })
    const index = new Map(list.map((m, i) => [m.key, i]))
    for (const don of donations) {
      const i = index.get(monthKey(new Date(don.date)))
      if (i === undefined) continue
      list[i].total += don.amount
      list[i].count += 1
    }
    return list
  }, [donations])

  const step = niceStep(Math.max(...months.map((m) => m.total)))
  const max = Math.ceil(Math.max(...months.map((m) => m.total), 1) / step) * step
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step)
  const average = months.reduce((n, m) => n + m.total, 0) / months.length
  const pct = (v: number) => `${(v / max) * 100}%`

  return (
    <div>
      <div className="relative flex h-64">
        {/* Y axis */}
        <div className="relative w-12 shrink-0 text-right text-xs whitespace-nowrap text-ink-soft tabular-nums" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-2 -translate-y-1/2" style={{ bottom: pct(t) }}>
              {compact(t)}
            </span>
          ))}
        </div>

        <div className="relative flex-1">
          {/* Hairline grid */}
          {ticks.map((t) => (
            <div key={t} className="absolute inset-x-0 h-px bg-slate-100" style={{ bottom: pct(t) }} aria-hidden />
          ))}
          {/* Average reference line, over the bars */}
          <div className="pointer-events-none absolute inset-x-0 z-10 border-t-[1.5px] border-dashed border-ink-soft/60" style={{ bottom: pct(average) }} aria-hidden>
            <span className="absolute -top-5 left-1 rounded bg-white/90 px-1 text-[11px] text-ink-soft">Moyenne {formatEuro(average)}</span>
          </div>

          <div className="absolute inset-0 flex items-end">
            {months.map((m, i) => {
              const isLast = i === months.length - 1
              return (
                <div
                  key={m.key}
                  className="relative flex h-full flex-1 items-end justify-center"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                >
                  {/* The whole column slot is the hit target */}
                  <div
                    className={cn('w-full max-w-6 rounded-t bg-(--accent) transition-opacity', hover !== null && hover !== i && 'opacity-50')}
                    style={{ height: pct(m.total) }}
                  />
                  {isLast && hover === null && (
                    <span className="absolute text-xs font-semibold tabular-nums" style={{ bottom: `calc(${pct(m.total)} + 4px)` }}>
                      {formatEuro(m.total)}
                    </span>
                  )}
                  {hover === i && (
                    <div
                      role="tooltip"
                      className={cn(
                        'absolute z-20 w-40 rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-lg',
                        i > 8 ? 'right-1/2' : 'left-1/2',
                      )}
                      style={{ bottom: `calc(${pct(m.total)} + 8px)` }}
                    >
                      <div className="font-semibold capitalize">{monthLong.format(m.date)}</div>
                      <div className="mt-1 flex justify-between">
                        <span className="text-ink-soft">Total</span>
                        <span className="font-semibold tabular-nums">{formatEuro(m.total)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-ink-soft">Dons</span>
                        <span className="tabular-nums">{m.count}</span>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
      {/* X axis */}
      <div className="ml-12 flex text-center text-xs text-ink-soft" aria-hidden>
        {months.map((m) => (
          <span key={m.key} className="flex-1 pt-2 capitalize">
            {monthShort.format(m.date).replace('.', '')}
          </span>
        ))}
      </div>

      {/* Table view for screen readers. In a div: a table ignores the 1px width of sr-only. */}
      <div className="sr-only">
        <table>
          <caption>Total des dons par mois, sur les 12 derniers mois</caption>
          <thead>
            <tr>
              <th>Mois</th>
              <th>Total</th>
              <th>Nombre de dons</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.key}>
                <td>{monthLong.format(m.date)}</td>
                <td>{formatEuro(m.total)}</td>
                <td>{m.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
