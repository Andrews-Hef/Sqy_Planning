import type { Person } from '@rassemble/shared'
import { useCallback, useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { api } from '../../lib/api'
import { useFetched } from '../../lib/useFetched'
import { useAppStore } from '../../store/useAppStore'

/**
 * The fiches of a saved list, found by the server when the list opens, then again whenever
 * the data they depend on changes. Mount with a `key` for another list or other criteria.
 */
export function useListPeople(listId: string) {
  const people = useAppStore((s) => s.people)
  const source = useAppStore(useShallow((s) => [s.people, s.groups, s.teams, s.households, s.customFields, s.customValues]))
  const fetcher = useCallback(() => api.personLists.people(listId), [listId])
  const { data, loading, error, retry } = useFetched(fetcher, source)

  const listed = useMemo((): Person[] => {
    const ids = new Set(data?.personIds)
    return people.filter((p) => ids.has(p.id))
  }, [people, data])

  return { loading, error, problems: data?.problems ?? [], people: listed, retry }
}
