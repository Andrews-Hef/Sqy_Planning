import type { Directory, DirectoryPerson } from '@rassemble/shared'
import { Cake, Mail, MapPin, Phone } from 'lucide-react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Avatar } from '../components/ui/Avatar'
import { BackLink } from '../components/ui/BackLink'
import { Card, EmptyCard } from '../components/ui/Card'
import { HistoryPending } from '../components/ui/HistoryPending'
import { SearchInput } from '../components/ui/SearchInput'
import { api } from '../lib/api'
import { formatDayMonth, fullName, normalize } from '../lib/format'
import { DirectoryChoiceCard } from './DirectoryChoiceCard'
import { useContacts } from './messages/useContacts'
import { WriteLink } from './messages/WriteLink'

/** The members who chose to appear, with only what they show. Read again at each visit: a choice may have changed. */
export function PortalDirectory() {
  const [directory, setDirectory] = useState<Directory>()
  const [error, setError] = useState<string>()
  const [query, setQuery] = useState('')

  const read = useCallback(() => {
    setError(undefined)
    api.directory.get().then(setDirectory, (err: Error) => setError(err.message))
  }, [])
  useEffect(read, [read])

  return (
    <div className="space-y-6">
      <div>
        <BackLink to="/portal">Accueil</BackLink>
        <h1 className="text-3xl font-bold tracking-tight">Annuaire des membres</h1>
        <p className="mt-1 text-ink-soft">Seulement les personnes qui ont choisi d’y figurer, avec ce qu’elles veulent bien montrer.</p>
      </div>
      {directory ? (
        <>
          <DirectoryChoiceCard directory={directory} onChange={setDirectory} />
          <People people={directory.people} query={query} onQuery={setQuery} />
        </>
      ) : (
        <Card>
          <HistoryPending error={error} retry={read} />
        </Card>
      )}
    </div>
  )
}

function People({ people, query, onQuery }: { people: DirectoryPerson[]; query: string; onQuery: (query: string) => void }) {
  const { contacts } = useContacts()
  const q = normalize(query.trim())
  const found = people.filter((p) => normalize(`${fullName(p)} ${p.city ?? ''}`).includes(q))
  if (people.length === 0) return <EmptyCard>Personne n’y figure pour le moment.</EmptyCard>
  return (
    <section>
      <h2 className="mb-3 font-semibold">Membres ({people.length})</h2>
      <SearchInput className="mb-4" aria-label="Rechercher un nom ou une ville" placeholder="Rechercher un nom ou une ville…" value={query} onChange={(e) => onQuery(e.target.value)} />
      {found.length === 0 ? (
        <EmptyCard>Personne ne correspond à cette recherche.</EmptyCard>
      ) : (
        <ul className="space-y-3">
          {found.map((p) => (
            <li key={p.id}>
              <Card className="flex items-start gap-3 p-4">
                <Avatar person={p} />
                <div className="min-w-0 flex-1 text-sm">
                  <h3 className="text-base font-semibold break-words">{fullName(p)}</h3>
                  <ul className="mt-1 space-y-1 text-ink-soft empty:hidden">
                    {p.phone && <Detail icon={<Phone />} label="Téléphone" href={`tel:${p.phone.replace(/[^+\d]/g, '')}`}>{p.phone}</Detail>}
                    {p.email && <Detail icon={<Mail />} label="E-mail" href={`mailto:${p.email}`}>{p.email}</Detail>}
                    {p.city && <Detail icon={<MapPin />} label="Ville">{p.city}</Detail>}
                    {/* Any leap year, for 29 February. */}
                    {p.birthday && <Detail icon={<Cake />} label="Anniversaire">{formatDayMonth(`2000-${p.birthday}`)}</Detail>}
                  </ul>
                  {contacts?.has(p.id) && <WriteLink person={p} className="mt-2" />}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Detail({ icon, label, href, children }: { icon: ReactNode; label: string; href?: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <span className="shrink-0 [&>svg]:size-4" aria-hidden>
        {icon}
      </span>
      <span className="sr-only">{label} : </span>
      {href ? (
        <a href={href} className="min-w-0 py-1 break-words text-(--accent) hover:underline">
          {children}
        </a>
      ) : (
        <span className="min-w-0 break-words">{children}</span>
      )}
    </li>
  )
}
