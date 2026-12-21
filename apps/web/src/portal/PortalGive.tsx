import { ExternalLink, Repeat } from 'lucide-react'
import { useMemo } from 'react'
import { Navigate } from 'react-router-dom'
import { Card, CardHeader } from '../components/ui/Card'
import { formatEuro, formatEuroExact, formatShortDate } from '../lib/format'
import { FUNDS } from '../modules/giving/givingMeta'
import { useAppStore } from '../store/useAppStore'

export function PortalGive() {
  const me = useAppStore((s) => s.currentUserId)
  const donations = useAppStore((s) => s.donations)
  const donationUrl = useAppStore((s) => s.organization.donationUrl)

  const { mine, yearTotal } = useMemo(() => {
    const year = new Date().getFullYear()
    const mine = donations.filter((d) => d.personId === me)
    const yearTotal = mine.filter((d) => new Date(d.date).getFullYear() === year).reduce((n, d) => n + d.amount, 0)
    return { mine, yearTotal }
  }, [donations, me])

  // No payment link set: online giving is off, the tab is hidden too.
  if (!donationUrl) return <Navigate to="/portal" replace />

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Faire un don</h1>
        <p className="mt-1 text-ink-soft">Merci pour votre générosité !</p>
      </div>

      <Card className="space-y-4 p-5">
        <p className="text-sm text-ink-soft">Le paiement se fait sur la page sécurisée de SumUp, qui s’ouvre dans un nouvel onglet.</p>
        <a
          href={donationUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-(--accent) px-5 text-sm font-semibold text-white shadow-sm transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)"
        >
          Faire un don <ExternalLink className="size-4" aria-hidden />
          <span className="sr-only">(nouvel onglet)</span>
        </a>
      </Card>

      {/* Gifts recorded before (or by an admin): only shown when there are some. */}
      {mine.length > 0 && (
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
          </ul>
        </Card>
      )}
    </div>
  )
}
