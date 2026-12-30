import type { JournalEntry, JournalFilters } from '@rassemble/shared'
import { useCallback, useEffect, useState } from 'react'
import { api } from '../../lib/api'

interface JournalState {
  entries: JournalEntry[]
  nextCursor?: number
  loading: boolean
  error: string
}

/**
 * The journal, page by page, for filters that do not change (remount with a `key` for others).
 * Not in the store: only this screen needs it, and only while it is open.
 */
export function useJournal(filters: JournalFilters) {
  const [state, setState] = useState<JournalState>({ entries: [], loading: true, error: '' })

  const fetchPage = useCallback(
    (cursor?: number) =>
      api
        .journal(filters, cursor)
        .then(({ entries, nextCursor }) => setState((s) => ({ entries: cursor ? [...s.entries, ...entries] : entries, nextCursor, loading: false, error: '' })))
        .catch((err: Error) => setState((s) => ({ ...s, loading: false, error: err.message }))),
    [filters],
  )

  useEffect(() => {
    void fetchPage()
  }, [fetchPage])

  /** The following page, or the one that just failed. */
  const loadNext = () => {
    setState((s) => ({ ...s, loading: true, error: '' }))
    void fetchPage(state.nextCursor)
  }

  return { ...state, loadNext }
}
