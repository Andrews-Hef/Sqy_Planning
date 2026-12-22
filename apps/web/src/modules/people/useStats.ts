import { useCallback } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { api } from '../../lib/api'
import type { Period } from '../../lib/period'
import { useFetched } from '../../lib/useFetched'
import { useAppStore } from '../../store/useAppStore'

/** The figures of a period, worked out by the server. Mount with a `key` for another period. */
export function useStats({ from, to }: Period) {
  const source = useAppStore(useShallow((s) => [s.people, s.groups, s.teams, s.households, s.headcounts, s.events, s.plans]))
  const fetcher = useCallback(() => api.stats({ from, to }), [from, to])
  return useFetched(fetcher, source)
}
