import { useMemo } from 'react'
import { ColumnChart } from '../../components/charts/ColumnChart'
import { formatEuro } from '../../lib/format'
import type { Donation } from '@rassemble/shared'
import { monthKey } from './givingMeta'

const monthShort = new Intl.DateTimeFormat('fr-FR', { month: 'short' })
const monthLong = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' })

const kilo = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const compact = (n: number) => (n >= 1000 ? `${kilo.format(n / 1000)} k€` : `${n} €`)

/** Column chart of the last 12 months, with a dashed line for the monthly average. */
export function MonthlyChart({ donations }: { donations: Donation[] }) {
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

  const average = months.reduce((n, m) => n + m.total, 0) / months.length

  return (
    <ColumnChart
      caption="Total des dons par mois, sur les 12 derniers mois"
      heading="Mois"
      columns={months.map((m) => ({
        key: m.key,
        label: monthShort.format(m.date).replace('.', ''),
        title: monthLong.format(m.date),
        value: m.total,
        details: [
          { label: 'Total', value: formatEuro(m.total) },
          { label: 'Nombre de dons', value: String(m.count) },
        ],
      }))}
      formatTick={compact}
      lastLabel={formatEuro(months[months.length - 1].total)}
      reference={{ value: average, label: `Moyenne ${formatEuro(average)}` }}
    />
  )
}
