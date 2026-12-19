import { Repeat } from 'lucide-react'
import { useMemo } from 'react'
import { Card, CardHeader } from '../components/ui/Card'
import { formatEuro, formatEuroExact, formatShortDate } from '../lib/format'
import { DonationForm } from '../modules/giving/DonationForm'
import { FUNDS } from '../modules/giving/givingMeta'
import { useAppStore } from '../store/useAppStore'

export function PortalGive() {
  const me = useAppStore((s) => s.currentUserId)
  const donations = useAppStore((s) => s.donations)

  const { mine, yearTotal } = useMemo(() => {
    const year = new Date().getFullYear()
    const mine = donations.filter((d) => d.personId === me)
    const yearTotal = mine.filter((d) => new Date(d.date).getFullYear() === year).reduce((n, d) => n + d.amount, 0)
    return { mine, yearTotal }
  }, [donations, me])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Faire un don</h1>
        <p className="mt-1 text-ink-soft">Merci pour votre générosité !</p>
      </div>

      <Card className="p-5">
        {/* key: reset the form when switching member in the demo */}
        <DonationForm key={me} personId={me} compact />
      </Card>

      <Card>
        <CardHeader title="Mes dons" subtitle={`Total ${new Date().getFullYear()} : ${formatEuro(yearTotal)}`} />
        <ul className="divide-y divide-line">
          {mine.slice(0, 8).map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <div>
                <div className="font-medium">{FUNDS[d.fund]}</div>
                <div className="flex items-center gap-1 text-ink-soft">
                  {formatShortDate(d.date)}
                  {d.recurring && (
                    <>
                      · <Repeat className="size-3" /> mensuel
                    </>
                  )}
                </div>
              </div>
              <span className="font-semibold tabular-nums">{formatEuroExact(d.amount)}</span>
            </li>
          ))}
          {mine.length === 0 && <li className="px-5 py-6 text-center text-sm text-ink-soft">Aucun don enregistré.</li>}
        </ul>
      </Card>
    </div>
  )
}
