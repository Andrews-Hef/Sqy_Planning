import { useMemo } from 'react'
import { fullName } from '../../lib/format'
import { useAppStore, usePeopleById } from '../../store/useAppStore'

/** The admins a task can be given to, by account, sorted by name. */
export function useAdmins() {
  const accounts = useAppStore((s) => s.accounts)
  const peopleById = usePeopleById()
  return useMemo(
    () =>
      accounts
        .filter((a) => a.role === 'admin')
        .map((a) => {
          const person = peopleById.get(a.personId)
          return { id: a.id, name: person ? fullName(person) : a.email }
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    [accounts, peopleById],
  )
}
