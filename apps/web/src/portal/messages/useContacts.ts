import { useCallback } from 'react'
import { api } from '../../lib/api'
import { useFetched } from '../../lib/useFetched'
import { useAppStore } from '../../store/useAppStore'
import { useHasMessages } from './useHasMessages'

/** Those I may write to: the API alone knows, and is asked again with each reload. */
export function useContacts() {
  const allowed = useHasMessages()
  const people = useAppStore((s) => s.people)
  const fetcher = useCallback(async () => new Set(allowed ? await api.privateMessages.contacts() : []), [allowed])
  const { data: contacts, error, retry } = useFetched(fetcher, people)
  return { contacts, error, retry }
}
