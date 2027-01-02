import { Pencil, Repeat, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../../components/ui/Avatar'
import { IconButton } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { Select } from '../../components/ui/Field'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Modal } from '../../components/ui/Modal'
import { PageHeader } from '../../components/ui/PageHeader'
import { SearchInput } from '../../components/ui/SearchInput'
import { dayFormatter, todayIn } from '../../lib/churchTime'
import { formatDateYear, formatEuro, formatEuroExact, fullName, normalize } from '../../lib/format'
import { useHistory } from '../../lib/useHistory'
import { useSave } from '../../lib/useSave'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import type { Donation, FundId } from '@rassemble/shared'
import { useAccess } from '../../app/useAccess'
import { DonationForm } from './DonationForm'
import { FundBreakdown } from './FundBreakdown'
import { FUNDS, METHODS } from './givingMeta'
import { MonthlyChart } from './MonthlyChart'

const PAGE = 15

export function GivingPage() {
  const { ready, error, retry } = useHistory('donations')
  return (
    <>
      <PageHeader title="Dons & cotisations" subtitle="Suivi des dons sur les 12 derniers mois" />
      {ready ? (
        <GivingReport />
      ) : (
        <Card>
          <HistoryPending error={error} retry={retry} />
        </Card>
      )}
    </>
  )
}

/** Totals, charts and search, worked out from every donation. */
function GivingReport() {
  const donations = useAppStore((s) => s.donations)
  const peopleById = usePeopleById()
  const { can } = useAccess()
  const timeZone = useAppStore((s) => s.timeZone)
  const today = todayIn(timeZone)
  const [query, setQuery] = useState('')
  const [fund, setFund] = useState<FundId | ''>('')
  const [shown, setShown] = useState(PAGE)
  const removeDonation = useAppStore((s) => s.removeDonation)
  /** The gift as it was when the form opened. */
  const [editing, setEditing] = useState<Donation | null>(null)
  const { error, saving, save } = useSave()

  const remove = (d: Donation, name: string) => {
    if (confirm(`Supprimer ${name} ? Il ne comptera plus dans les totaux. Cette suppression est définitive.`)) void save(() => removeDonation(d.id))
  }

  const stats = useMemo(() => {
    const dayOf = dayFormatter(timeZone)
    /** The same day a year earlier (on 29 February, a day that does not exist but sorts right). */
    const yearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`
    let month = 0
    let ytd = 0
    let year = 0
    const donors = new Set<string>()
    for (const d of donations) {
      const day = dayOf(d.date)
      if (day.slice(0, 7) === today.slice(0, 7)) month += d.amount
      if (day.slice(0, 4) === today.slice(0, 4)) ytd += d.amount
      if (day >= yearAgo) {
        year += d.amount
        if (d.personId) donors.add(d.personId)
      }
    }
    const lastYear = donations.filter((d) => dayOf(d.date) >= yearAgo)
    return { month, ytd, donors: donors.size, average: lastYear.length ? year / lastYear.length : 0, lastYear }
  }, [donations, timeZone, today])

  const filtered = useMemo(() => {
    const q = normalize(query.trim())
    return donations.filter((d) => {
      if (fund && d.fund !== fund) return false
      if (!q) return true
      const p = d.personId ? peopleById.get(d.personId) : undefined
      return normalize(p ? fullName(p) : 'anonyme').includes(q)
    })
  }, [donations, fund, query, peopleById])

  return (
    <>
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Ce mois-ci" value={formatEuro(stats.month)} />
        <Stat label={`Depuis le 1er janvier ${today.slice(0, 4)}`} value={formatEuro(stats.ytd)} />
        <Stat label="Donateurs (12 mois)" value={String(stats.donors)} />
        <Stat label="Don moyen" value={formatEuro(stats.average)} />
      </div>

      <div className="mb-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Dons par mois" subtitle="Total mensuel, 12 derniers mois" />
          <div className="px-5 py-5">
            <MonthlyChart donations={stats.lastYear} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Répartition par affectation" subtitle="12 derniers mois" />
          <div className="px-5 py-5">
            <FundBreakdown donations={stats.lastYear} />
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="min-w-0 xl:col-span-2">
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
            <h2 className="mr-auto font-semibold">Historique des transactions</h2>
            <SearchInput
              className="w-full sm:w-52"
              aria-label="Rechercher un donateur"
              placeholder="Donateur…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setShown(PAGE)
              }}
            />
            <Select
              aria-label="Filtrer par affectation"
              value={fund}
              onChange={(e) => {
                setFund(e.target.value as FundId | '')
                setShown(PAGE)
              }}
              className="w-auto"
            >
              <option value="">Toutes les affectations</option>
              {Object.entries(FUNDS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </div>
          {error && <ErrorMessage className="px-5 pt-4">{error}</ErrorMessage>}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold text-ink-soft">
                  <th className="px-3 sm:px-5 py-3">Date</th>
                  <th className="px-3 sm:px-5 py-3">Donateur</th>
                  <th className="hidden px-3 sm:px-5 py-3 md:table-cell">Affectation</th>
                  <th className="hidden px-3 sm:px-5 py-3 sm:table-cell">Moyen</th>
                  <th className="px-3 sm:px-5 py-3 text-right">Montant</th>
                  <th className="py-3 pr-2 sm:pr-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.slice(0, shown).map((d) => {
                  const p = d.personId ? peopleById.get(d.personId) : undefined
                  const name = `le don de ${formatEuroExact(d.amount)} du ${formatDateYear(d.date)} (${p ? fullName(p) : 'anonyme'})`
                  return (
                    <tr key={d.id}>
                      <td className="px-3 sm:px-5 py-2.5 text-ink-soft sm:whitespace-nowrap">{formatDateYear(d.date)}</td>
                      <td className="px-3 sm:px-5 py-2.5">
                        {p && !can('people') ? (
                          <span className="flex items-center gap-2 font-medium">
                            <Avatar person={p} size="sm" className="hidden sm:flex" /> {fullName(p)}
                          </span>
                        ) : p ? (
                          <Link to={`/people/${p.id}`} className="flex items-center gap-2 font-medium hover:underline">
                            <Avatar person={p} size="sm" className="hidden sm:flex" /> {fullName(p)}
                          </Link>
                        ) : (
                          <span className="text-ink-soft italic">Anonyme</span>
                        )}
                      </td>
                      <td className="hidden px-3 sm:px-5 py-2.5 md:table-cell">{FUNDS[d.fund]}</td>
                      <td className="hidden px-3 sm:px-5 py-2.5 sm:table-cell">
                        <span className="inline-flex items-center gap-1">
                          {METHODS[d.method]}
                          {d.recurring && <Repeat className="size-3.5 text-ink-soft" aria-label="récurrent" />}
                        </span>
                      </td>
                      <td className="px-3 sm:px-5 py-2.5 text-right font-semibold whitespace-nowrap tabular-nums">{formatEuroExact(d.amount)}</td>
                      <td className="py-2.5 pr-2 sm:pr-3">
                        <div className="flex flex-col items-end sm:flex-row sm:justify-end">
                          <IconButton aria-label={`Modifier ${name}`} onClick={() => setEditing(d)}>
                            <Pencil className="size-4" />
                          </IconButton>
                          <IconButton aria-label={`Supprimer ${name}`} className="hover:text-red-600" disabled={saving} onClick={() => remove(d, name)}>
                            <Trash2 className="size-4" />
                          </IconButton>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {filtered.length === 0 && <p className="px-5 py-8 text-center text-sm text-ink-soft">Aucune transaction.</p>}
          </div>
          <div className="flex items-center justify-between border-t border-line px-5 py-3 text-xs text-ink-soft">
            <span>
              {Math.min(shown, filtered.length)} sur {filtered.length} transactions · total {formatEuroExact(filtered.reduce((n, d) => n + d.amount, 0))}
            </span>
            {shown < filtered.length && (
              <button type="button" onClick={() => setShown((s) => s + PAGE * 2)} className="font-semibold text-(--accent) hover:underline">
                Afficher plus
              </button>
            )}
          </div>
        </Card>

        <Card className="self-start">
          <CardHeader title="Simuler un don" subtitle="Enregistre un don sans paiement réel" />
          <div className="px-5 py-5">
            <DonationForm />
          </div>
        </Card>
      </div>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title="Modifier le don">
        {editing && <DonationForm initial={editing} onDone={() => setEditing(null)} />}
      </Modal>
    </>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="px-5 py-4">
      <div className="text-sm text-ink-soft">{label}</div>
      <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
    </Card>
  )
}
