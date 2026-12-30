import type { HistoryScope } from '@rassemble/shared'
import { useEffect } from 'react'
import { useAppStore } from '../store/useAppStore'

/**
 * For a page that shows old data (see HistoryData): reads it when the page opens, then with every
 * realtime reload until it closes. Until `ready`, the lists of the store only hold a part of it: show
 * `HistoryPending` in place of what is worked out from them. Without a scope, nothing is read.
 */
export function useHistory(scope: HistoryScope | undefined) {
  const openHistory = useAppStore((s) => s.openHistory)
  const readHistory = useAppStore((s) => s.readHistory)
  const state = useAppStore((s) => (scope ? s.history[scope] : undefined))
  useEffect(() => (scope ? openHistory(scope) : undefined), [openHistory, scope])
  return { ready: state === 'ready', stale: state !== 'ready' && !!state?.stale, error: state === 'ready' ? undefined : state?.error, retry: () => void (scope && readHistory(scope)) }
}

export type History = Pick<ReturnType<typeof useHistory>, 'ready' | 'error' | 'retry'>

/** Two parts of the history that one page needs together. */
export const bothHistories = (a: History, b: History): History => ({
  ready: a.ready && b.ready,
  error: a.error ?? b.error,
  retry: () => {
    if (a.error) a.retry()
    if (b.error) b.retry()
  },
})

function usePast(scope: HistoryScope, needed: boolean) {
  const history = useHistory(needed ? scope : undefined)
  return { ...history, ready: !needed || history.ready }
}

/** `useHistory` for a page that shows plans from before `plansSince`. `needed`: whether it shows any right now. */
export const usePastPlans = (needed = true) => usePast('plans', needed)

/** Same for events from before `eventsSince`. */
export const usePastEvents = (needed = true) => usePast('events', needed)
