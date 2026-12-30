import type { InactivePerson, Person } from '@rassemble/shared'
import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { api } from '../../lib/api'
import { useFetched } from '../../lib/useFetched'
import { useAppStore, usePeopleById } from '../../store/useAppStore'

/** The fiches without any activity for three years, found by the server. Super-admins only. */
export function useInactivePeople() {
  const peopleById = usePeopleById()
  const source = useAppStore(useShallow((s) => [s.people, s.plans, s.groups, s.teams, s.tasks]))
  const { data, loading, error, retry } = useFetched<InactivePerson[]>(api.people.inactive, source)
  const inactive = useMemo(
    () =>
      (data ?? []).flatMap(({ personId, lastActivity }): { person: Person; lastActivity: string }[] => {
        const person = peopleById.get(personId)
        return person ? [{ person, lastActivity }] : []
      }),
    [data, peopleById],
  )
  return { inactive, loading, error, retry }
}
