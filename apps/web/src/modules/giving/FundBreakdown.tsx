import { useMemo } from 'react'
import { formatEuro } from '../../lib/format'
import type { Donation, FundId } from '@rassemble/shared'
import { FUNDS } from './givingMeta'

/**
 * Horizontal bars per fund. Funds are named by their row label, so a single
 * hue is enough (no categorical palette, identity never relies on colour).
 */
export function FundBreakdown({ donations }: { donations: Donation[] }) {
  const rows = useMemo(() => {
    const totals = new Map<FundId, number>()
    for (const d of donations) totals.set(d.fund, (totals.get(d.fund) ?? 0) + d.amount)
    const sum = [...totals.values()].reduce((a, b) => a + b, 0)
    return [...totals.entries()]
      .map(([fund, total]) => ({ fund, total, share: sum ? total / sum : 0 }))
      .sort((a, b) => b.total - a.total)
  }, [donations])

  const max = Math.max(...rows.map((r) => r.total), 1)

  if (rows.length === 0) return <p className="py-6 text-center text-sm text-ink-soft">Aucun don sur la période.</p>

  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.fund} title={`${FUNDS[r.fund]} : ${formatEuro(r.total)} (${Math.round(r.share * 100)} %)`}>
          <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
            <span>{FUNDS[r.fund]}</span>
            <span className="text-xs text-ink-soft tabular-nums">{Math.round(r.share * 100)} %</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-3 flex-1">
              <div className="h-full rounded-r bg-(--accent)" style={{ width: `${(r.total / max) * 100}%` }} />
            </div>
            <span className="w-20 text-right text-sm font-semibold tabular-nums">{formatEuro(r.total)}</span>
          </div>
        </li>
      ))}
    </ul>
  )
}
