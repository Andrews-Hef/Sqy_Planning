import { ChevronRight, Download, FileUp, Search, SearchX, UserPlus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Avatar } from '../../components/ui/Avatar'
import { Badge, MEMBERSHIP_LABEL, MembershipBadge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Input, Select } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { ALL_STATUSES } from '../../components/ui/Badge'
import { api } from '../../lib/api'
import { downloadCsv } from '../../lib/download'
import { cn, fullName, normalize } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import type { MembershipStatus } from '@rassemble/shared'
import { ImportPeopleModal } from './ImportPeopleModal'
import { PersonForm } from './PersonForm'

export function PeoplePage() {
  const people = useAppStore((s) => s.people)
  const addPerson = useAppStore((s) => s.addPerson)
  const navigate = useNavigate()

  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<MembershipStatus | 'all'>('all')
  const [tag, setTag] = useState('')
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  const [exporting, setExporting] = useState(false)

  const exportCsv = async () => {
    setExporting(true)
    try {
      downloadCsv(await api.people.exportCsv(), `personnes-${new Date().toISOString().slice(0, 10)}.csv`)
    } catch (err) {
      useAppStore.setState({ error: (err as Error).message })
    } finally {
      setExporting(false)
    }
  }

  const tags = useMemo(() => [...new Set(people.flatMap((p) => p.tags ?? []))].sort((a, b) => a.localeCompare(b, 'fr')), [people])

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: people.length }
    for (const p of people) c[p.status] = (c[p.status] ?? 0) + 1
    return c
  }, [people])

  const filtered = useMemo(() => {
    const q = normalize(query.trim())
    return people
      .filter((p) => status === 'all' || p.status === status)
      .filter((p) => !tag || p.tags?.includes(tag))
      .filter((p) => !q || normalize(`${p.firstName} ${p.lastName} ${p.email} ${p.phone} ${p.city}`).includes(q))
      .sort((a, b) => a.lastName.localeCompare(b.lastName, 'fr') || a.firstName.localeCompare(b.firstName, 'fr'))
  }, [people, query, status, tag])

  const hasFilters = query || status !== 'all' || tag

  return (
    <>
      <PageHeader
        title="Personnes"
        subtitle={`${people.length} personnes dans l’annuaire`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={exportCsv} disabled={exporting}>
              <Download className="size-4" /> Exporter
            </Button>
            <Button variant="secondary" onClick={() => setImporting(true)}>
              <FileUp className="size-4" /> Importer
            </Button>
            <Button onClick={() => setAdding(true)}>
              <UserPlus className="size-4" /> Ajouter une personne
            </Button>
          </div>
        }
      />

      {/* Status filter pills */}
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtrer par statut">
        {(['all', ...ALL_STATUSES] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={status === s}
            onClick={() => setStatus(s)}
            className={cn(
              'rounded-full border px-3.5 py-1.5 text-sm font-semibold transition',
              status === s ? 'border-(--accent) bg-(--accent) text-white' : 'border-line bg-white text-ink-soft hover:border-slate-300 hover:text-ink',
            )}
          >
            {s === 'all' ? 'Tous' : MEMBERSHIP_LABEL[s]}
            <span className={cn('ml-1.5 text-xs', status === s ? 'text-white/80' : 'text-slate-400')}>{counts[s] ?? 0}</span>
          </button>
        ))}
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              type="search"
              aria-label="Rechercher une personne"
              placeholder="Rechercher par nom, e-mail, téléphone, ville…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select aria-label="Filtrer par tag" value={tag} onChange={(e) => setTag(e.target.value)} className="w-auto min-w-44">
            <option value="">Tous les tags</option>
            {tags.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setQuery('')
                setStatus('all')
                setTag('')
              }}
            >
              <X className="size-3.5" /> Effacer les filtres
            </Button>
          )}
        </div>

        {filtered.length === 0 ? (
          <EmptyState icon={<SearchX className="size-6" />} title="Aucune personne trouvée">
            Essayez un autre terme de recherche ou retirez des filtres.
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold tracking-wide text-ink-soft uppercase">
                  <th className="px-4 py-3">Nom</th>
                  <th className="hidden px-4 py-3 md:table-cell">Contact</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="hidden px-4 py-3 lg:table-cell">Tags</th>
                  <th className="w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => navigate(`/people/${p.id}`)}
                    className="cursor-pointer transition hover:bg-(--accent)/4"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar person={p} />
                        <div>
                          {/* Real link for keyboard users and middle-click. */}
                          <a
                            href={`/people/${p.id}`}
                            onClick={(e) => {
                              e.preventDefault()
                              e.stopPropagation()
                              navigate(`/people/${p.id}`)
                            }}
                            className="font-semibold text-ink hover:underline"
                          >
                            {fullName(p)}
                          </a>
                          <div className="text-xs text-ink-soft">{p.city}</div>
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-4 py-3 md:table-cell">
                      <div className="text-ink">{p.email}</div>
                      <div className="text-xs text-ink-soft">{p.phone}</div>
                    </td>
                    <td className="px-4 py-3">
                      <MembershipBadge status={p.status} />
                    </td>
                    <td className="hidden px-4 py-3 lg:table-cell">
                      <div className="flex flex-wrap gap-1">
                        {p.tags?.map((t) => (
                          <Badge key={t}>{t}</Badge>
                        ))}
                      </div>
                    </td>
                    <td className="pr-4 text-slate-300">
                      <ChevronRight className="size-4" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="border-t border-line px-4 py-3 text-xs text-ink-soft">
          {filtered.length} résultat{filtered.length > 1 ? 's' : ''}
        </div>
      </Card>

      <Modal open={adding} onClose={() => setAdding(false)} title="Ajouter une personne" size="lg">
        <PersonForm
          onCancel={() => setAdding(false)}
          onSubmit={(draft) => {
            const id = addPerson(draft)
            setAdding(false)
            navigate(`/people/${id}`)
          }}
        />
      </Modal>

      <ImportPeopleModal open={importing} onClose={() => setImporting(false)} />
    </>
  )
}
