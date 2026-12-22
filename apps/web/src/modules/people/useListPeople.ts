import type { Person, PersonListResult } from '@rassemble/shared'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/api'
import { useAppStore } from '../../store/useAppStore'

/**
 * The fiches of a saved list, found by the server when the list opens, then again whenever
 * the data they depend on changes. Mount with a `key` for another list or other criteria.
 */
export function useListPeople(listId: string) {
  const people = useAppStore((s) => s.people)
  const groups = useAppStore((s) => s.groups)
  const teams = useAppStore((s) => s.teams)
  const households = useAppStore((s) => s.households)
  const [result, setResult] = useState<PersonListResult | null>(null)
  const [error, setError] = useState('')

  /** Returns a function that ignores the answer, for when a newer request replaces this one. */
  const load = useCallback(() => {
    let ignored = false
    api.personLists.people(listId).then(
      (r) => {
        if (ignored) return
        setResult(r)
        setError('')
      },
      (err: Error) => {
        if (!ignored) setError(err.message)
      },
    )
    return () => {
      ignored = true
    }
  }, [listId])

  useEffect(load, [load, people, groups, teams, households])

  const listed = useMemo((): Person[] => {
    const ids = new Set(result?.personIds)
    return people.filter((p) => ids.has(p.id))
  }, [people, result])

  return { loading: !result && !error, error, problems: result?.problems ?? [], people: listed, retry: load }
}
