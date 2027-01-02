import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../../components/ui/Avatar'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { SearchInput } from '../../components/ui/SearchInput'
import { byLastName, fullName, normalize } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { useContacts } from './useContacts'

/** Choosing who to write to: each name opens the conversation. */
export function ContactList() {
  const people = useAppStore((s) => s.people)
  const { contacts, error, retry } = useContacts()
  const [query, setQuery] = useState('')
  if (!contacts) return <HistoryPending error={error} retry={retry} />

  const reachable = people.filter((p) => contacts.has(p.id))
  if (reachable.length === 0) {
    return (
      <p className="text-sm text-ink-soft">
        Personne pour le moment. Vous pouvez écrire aux personnes de vos groupes qui ont un compte, et à celles qui figurent dans{' '}
        <Link to="/portal/directory" className="font-semibold text-(--accent) hover:underline">
          l’annuaire
        </Link>
        .
      </p>
    )
  }
  const found = reachable.filter((p) => normalize(fullName(p)).includes(normalize(query.trim()))).sort(byLastName)
  return (
    <>
      <SearchInput className="mb-3" aria-label="Rechercher une personne" placeholder="Rechercher une personne…" value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul className="-mx-2 max-h-80 overflow-y-auto">
        {found.map((p) => (
          <li key={p.id}>
            <Link to={`/portal/messages/${p.id}`} className="flex items-center gap-3 rounded-xl px-2 py-2 transition hover:bg-(--accent)/6">
              <Avatar person={p} size="sm" />
              <span className="min-w-0 flex-1 text-sm font-medium wrap-anywhere">{fullName(p)}</span>
              <ChevronRight className="size-4 shrink-0 text-ink-soft" aria-hidden />
            </Link>
          </li>
        ))}
        {found.length === 0 && <li className="px-2 py-6 text-center text-sm text-ink-soft">Personne ne correspond à cette recherche.</li>}
      </ul>
    </>
  )
}
