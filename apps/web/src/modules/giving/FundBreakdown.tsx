import { useMemo } from 'react'
import { BarList } from '../../components/charts/BarList'
import { formatEuro } from '../../lib/format'
import type { Donation, FundId } from '@rassemble/shared'
import { FUNDS } from './givingMeta'

/** Horizontal bars per fund, the largest first. */
export function FundBreakdown({ donations }: { donations: Donation[] }) {
  const rows = useMemo(() => {
    const totals = new Map<FundId, number>()
    for (const d of donations) totals.set(d.fund, (totals.get(d.fund) ?? 0) + d.amount)
    const sum = [...totals.values()].reduce((a, b) => a + b, 0)
    return [...totals.entries()]
      .map(([fund, value]) => ({ key: fund, label: FUNDS[fund], value, share: sum ? value / sum : 0 }))
      .sort((a, b) => b.value - a.value)
  }, [donations])

  if (rows.length === 0) return <p className="py-6 text-center text-sm text-ink-soft">Aucun don sur la période.</p>

  return <BarList rows={rows} caption="Dons par affectation" headings={['Affectation', 'Total']} formatValue={formatEuro} />
}
