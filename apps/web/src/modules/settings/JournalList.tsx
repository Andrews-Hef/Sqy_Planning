import type { JournalEntry, JournalFilters } from '@rassemble/shared'
import { History } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/PageHeader'
import { formatDateYear, formatTime } from '../../lib/format'
import { ACTION_LABEL, authorLabel, objectPath, typeLabel } from './journalUtils'
import { useJournal } from './useJournal'

/** Give it a `key` that changes with the filters. */
export function JournalList({ filters }: { filters: JournalFilters }) {
  const { entries, nextCursor, loading, error, loadNext } = useJournal(filters)

  return (
    <>
      {entries.length > 0 && (
        <ul className="divide-y divide-line">
          {entries.map((entry) => (
            <JournalRow key={entry.id} entry={entry} />
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="m-5 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {loading && (
        <p role="status" className="p-5 text-center text-sm text-ink-soft">
          Chargement…
        </p>
      )}
      {!loading && !error && entries.length === 0 && (
        <EmptyState icon={<History className="size-6" />} title="Aucune ligne">
          Aucune modification ne correspond à ces filtres.
        </EmptyState>
      )}
      {!loading && (error || nextCursor) && (
        <div className="flex justify-center border-t border-line p-4">
          <Button variant="secondary" onClick={loadNext}>
            {error ? 'Réessayer' : 'Afficher la suite'}
          </Button>
        </div>
      )}
    </>
  )
}

function JournalRow({ entry }: { entry: JournalEntry }) {
  const path = objectPath(entry)
  return (
    <li className="px-5 py-3 text-sm">
      <p className="font-medium">
        {ACTION_LABEL[entry.action]} · {typeLabel(entry.type)}
      </p>
      <p className="text-ink-soft">
        {authorLabel(entry)}, le <time dateTime={entry.at}>{`${formatDateYear(entry.at)} à ${formatTime(entry.at)}`}</time>
      </p>
      {entry.objectId && (
        <p className="text-xs break-all text-ink-soft">
          Identifiant :{' '}
          {path ? (
            <Link to={path} className="font-medium underline">
              {entry.objectId}
            </Link>
          ) : (
            entry.objectId
          )}
        </p>
      )}
    </li>
  )
}
