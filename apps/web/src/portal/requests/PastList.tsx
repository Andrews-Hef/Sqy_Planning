import type { ReactNode } from 'react'
import { Button } from '../../components/ui/Button'
import { EmptyCard } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { HistoryPending } from '../../components/ui/HistoryPending'
import type { ReadPage } from './requestUtils'
import { usePastRequests } from './usePastRequests'

interface Props<T> {
  read: ReadPage<T>
  /** Read again when it changes. */
  source: unknown
  /** What the filters of the screen keep, among the pages already read. */
  keep: (item: T) => boolean
  empty: string
  children: (items: T[]) => ReactNode
}

/** Finished requests read on demand. Give it a `key` that changes with `read`. */
export function PastList<T>({ read, source, keep, empty, children }: Props<T>) {
  const { items, next, loading, error, more, retry } = usePastRequests(read, source)
  if (!items) return <HistoryPending error={error} retry={retry} />
  const shown = items.filter(keep)
  return (
    <div className="space-y-3">
      {shown.length ? children(shown) : <EmptyCard>{next ? 'Aucun résultat parmi les demandes déjà affichées. Affichez la suite pour continuer.' : empty}</EmptyCard>}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {next && <div className="flex justify-center">
        <Button variant="secondary" disabled={loading} onClick={more}>{loading ? 'Chargement…' : error ? 'Réessayer' : 'Afficher la suite'}</Button>
      </div>}
    </div>
  )
}
