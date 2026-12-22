import { useMemo } from 'react'
import { ColumnChart } from '../../components/charts/ColumnChart'
import { addMonths, dayFormatter, todayIn } from '../../lib/churchTime'
import { formatEuro, formatMonth, formatShortMonth } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import type { Donation } from '@rassemble/shared'

const kilo = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const compact = (n: number) => (n >= 1000 ? `${kilo.format(n / 1000)} k€` : `${n} €`)

/** Column chart of the last 12 months, with a dashed line for the monthly average. */
export function MonthlyChart({ donations }: { donations: Donation[] }) {
  const timeZone = useAppStore((s) => s.timeZone)
  const today = todayIn(timeZone)
  const months = useMemo(() => {
    const dayOf = dayFormatter(timeZone)
    const list = Array.from({ length: 12 }, (_, i) => ({ key: addMonths(today, i - 11).slice(0, 7), total: 0, count: 0 }))
    const index = new Map(list.map((m, i) => [m.key, i]))
    for (const don of donations) {
      const i = index.get(dayOf(don.date).slice(0, 7))
      if (i === undefined) continue
      list[i].total += don.amount
      list[i].count += 1
    }
    return list
  }, [donations, timeZone, today])

  const average = months.reduce((n, m) => n + m.total, 0) / months.length

  return (
    <ColumnChart
      caption="Total des dons par mois, sur les 12 derniers mois"
      heading="Mois"
      columns={months.map((m) => ({
        key: m.key,
        label: formatShortMonth(m.key),
        title: formatMonth(m.key),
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
