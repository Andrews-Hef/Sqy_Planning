import type { HistoryData, HistoryScope } from '@rassemble/shared'
import { api } from '../lib/api'
import { setDisplayZone } from '../lib/format'
import { ConnectionError } from '../lib/http'
import { withHistory } from './history'
import type { Slice } from './slice'
import { EMPTY } from './state'
import { useAuthStore } from './useAuthStore'
import { useConnectionStore } from './useConnectionStore'

/** A member receives nothing of the others' fiches but their names. */
const NO_CONTACT = { email: '', phone: '', address: '', city: '' }

export interface LoadActions {
  /** Load (or reload) everything the user may see. */
  load: () => Promise<void>
  /** A page shows this part of the history (admin): reads it, now and with every `load`. Returns the function to close it. See `useHistory`. */
  openHistory: (scope: HistoryScope) => () => void
  /** Reads it again after a failure. */
  readHistory: (scope: HistoryScope) => Promise<void>
  clear: () => void
  dismissError: () => void
}

export const loadActions: Slice<LoadActions> = ({ set, get }) => {
  /** What the open pages show, one entry per page. */
  let opened: HistoryScope[] = []
  /** Number of `load` started: each one reads the history of the open pages again. */
  let loads = 0

  return {
    load: async () => {
      const userId = useAuthStore.getState().session?.user.id
      // Signed out, or someone else signed in, since the request left.
      const outdated = () => useAuthStore.getState().session?.user.id !== userId
      // Automatic retries keep the current screen instead of blinking.
      if (get().status !== 'ready' && !useConnectionStore.getState().interrupted) set({ status: 'loading' })
      loads++
      try {
        const data = await api.bootstrap()
        const read = new Map<HistoryScope, Partial<HistoryData>>()
        // Again for the pages opened meanwhile: nothing they show may be missing from what is set below.
        for (let left = opened; left.length > 0; left = opened.filter((x) => !read.has(x))) {
          await Promise.all(left.map(async (scope) => read.set(scope, await api.history(scope))))
        }
        if (outdated()) return
        setDisplayZone(data.timeZone)
        // The first load has just succeeded: forget why the previous attempts failed.
        set({ ...data, ...withHistory(data, [...read.values()]), history: Object.fromEntries(opened.map((x) => [x, 'ready'])), messageCounts: data.messageCounts ?? [], people: data.people.map((p) => ({ ...NO_CONTACT, ...p })), accounts: data.accounts ?? [], households: data.households ?? [], headcounts: data.headcounts ?? [], personLists: data.personLists ?? [], tasks: data.tasks ?? [], customFields: data.customFields ?? [], customValues: data.customValues ?? [], formCounts: data.formCounts ?? [], pathways: data.pathways ?? [], pathwayFollowUps: data.pathwayFollowUps ?? [], status: 'ready', ...(get().status !== 'ready' && { error: null }) })
      } catch (err) {
        if (outdated()) return
        // The pages still waiting for their history say why; the others keep what they show.
        set((s) => ({ history: Object.fromEntries(opened.map((x) => [x, s.history[x] ?? { error: (err as Error).message }])) }))
        if (get().status !== 'ready') set({ status: 'error', error: (err as Error).message })
        // An interruption has its own notice (DataGate) and the reload is automatic.
        else if (!(err instanceof ConnectionError)) set({ error: (err as Error).message })
      }
    },
    openHistory: (scope) => {
      opened = [...opened, scope]
      void get().readHistory(scope)
      return () => {
        opened = opened.toSpliced(opened.indexOf(scope), 1)
        if (!opened.includes(scope)) set((s) => ({ history: { ...s.history, [scope]: undefined } }))
      }
    },
    readHistory: async (scope) => {
      const before = loads
      // A `load` started since reads it too, and more recently; a closed page no longer needs it.
      const outdated = () => loads !== before || !opened.includes(scope)
      set((s) => ({ history: { ...s.history, [scope]: undefined } }))
      try {
        const part = await api.history(scope)
        if (!outdated()) set((s) => ({ ...withHistory(s, [part]), history: { ...s.history, [scope]: 'ready' } }))
      } catch (err) {
        if (!outdated()) set((s) => ({ history: { ...s.history, [scope]: { error: (err as Error).message } } }))
      }
    },
    clear: () => set({ ...EMPTY, status: 'idle', error: null, history: {} }),
    dismissError: () => set({ error: null }),
  }
}
