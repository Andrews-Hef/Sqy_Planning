import { Repeat } from 'lucide-react'
import { useMemo } from 'react'
import { Navigate } from 'react-router-dom'
import { ButtonLink } from '../components/ui/Button'
import { Card, CardHeader } from '../components/ui/Card'
import { Masked } from '../components/ui/Masked'
import { dayFormatter, todayIn } from '../lib/churchTime'
import { formatEuro, formatEuroExact, formatShortDate } from '../lib/format'
import { FUNDS } from '../modules/giving/givingMeta'
import { useAppStore } from '../store/useAppStore'
import { useViewing } from '../store/useViewAsStore'

export function PortalGive() {
  const me = useAppStore((s) => s.currentUserId)
  const donations = useAppStore((s) => s.donations)
  const donationUrl = useAppStore((s) => s.organization.donationUrl)

  const viewing = useViewing()
  const timeZone = useAppStore((s) => s.timeZone)
  const year = todayIn(timeZone).slice(0, 4)

  const { mine, yearTotal } = useMemo(() => {
    const dayOf = dayFormatter(timeZone)
    const mine = donations.filter((d) => d.personId === me)
    const yearTotal = mine.filter((d) => dayOf(d.date).startsWith(year)).reduce((n, d) => n + d.amount, 0)
    return { mine, yearTotal }
  }, [donations, me, timeZone, year])

  // No payment link set: online giving is off, the tab is hidden too.
  if (!donationUrl) return <Navigate to="/portal" replace />

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Faire un don</h1>
        <p className="mt-1 text-ink-soft">Merci pour votre générosité !</p>
      </div>

      <Card className="space-y-4 p-5">
        <p className="text-sm text-ink-soft">Le paiement se fait sur la page sécurisée de SumUp, qui s’ouvre dans un nouvel onglet.</p>
        <ButtonLink href={donationUrl} className="w-full">
          Faire un don
        </ButtonLink>
      </Card>

      {viewing && (
        <Card className="space-y-2 p-5">
          <h2 className="font-semibold">Mes dons</h2>
          <Masked />
        </Card>
      )}

      {/* Gifts recorded before (or by an admin): only shown when there are some. */}
      {mine.length > 0 && (
        <Card>
          <CardHeader title="Mes dons" subtitle={`Total ${year} : ${formatEuro(yearTotal)}`} />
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
          </ul>
        </Card>
      )}
    </div>
  )
}
