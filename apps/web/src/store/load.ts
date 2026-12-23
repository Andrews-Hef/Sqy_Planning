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
  // Opening the same history on two successive pages must not let the first reply replace the second.
  const latestRead = new Map<HistoryScope, symbol>()
  const retryTogether = new Set<HistoryScope>()

  // Keep the last complete list visible, but do not use it to confirm a loss after a failed refresh.
  const failedTasks = (error: string) => {
    const last = get().history.tasks
    retryTogether.add('tasks')
    return { error, stale: last === 'ready' || !!last?.stale }
  }

  return {
    load: async () => {
      const userId = useAuthStore.getState().session?.user.id
      const loadId = ++loads
      const tasks = get().tasks
      // Only the latest refresh for this session can replace the snapshot.
      const outdated = () => loads !== loadId || useAuthStore.getState().session?.user.id !== userId
      // Automatic retries keep the current screen instead of blinking.
      if (get().status !== 'ready' && !useConnectionStore.getState().interrupted) set({ status: 'loading' })
      try {
        const data = await api.bootstrap()
        if (outdated()) return
        const taskRequest = Symbol()
        const read = new Map<HistoryScope, Partial<HistoryData>>()
        const failures = new Map<HistoryScope, Error>()
        // Again for the pages opened meanwhile: nothing they show may be missing from what is set below.
        for (let left = opened; left.length > 0 && !outdated(); left = opened.filter((x) => !read.has(x) && !failures.has(x))) {
          await Promise.all([...new Set(left)].map(async (scope) => {
            if (scope === 'tasks') latestRead.set(scope, taskRequest)
            try {
              read.set(scope, await api.history(scope))
            } catch (err) {
              failures.set(scope, err as Error)
            }
          }))
        }
        if (outdated()) return
        // A task write or a newer page may have overtaken the request. Read a consistent snapshot again.
        if (get().tasks !== tasks || (opened.includes('tasks') && latestRead.get('tasks') !== taskRequest)) return get().load()
        retryTogether.clear()
        const parts = [...read].filter(([scope]) => opened.includes(scope))
        const failed = [...failures].filter(([scope]) => opened.includes(scope))
        if (failed.length > 0) {
          const current = get()
          // Preserve the last complete snapshot. Mixing it with partial reads can restore deleted rows.
          const history = Object.fromEntries(opened.map((scope) => {
            const error = failures.get(scope)?.message ?? 'Actualisation incomplète. Réessayez.'
            if (scope === 'tasks') return [scope, failedTasks(error)]
            if (current.history[scope] === 'ready') return [scope, 'ready' as const]
            retryTogether.add(scope)
            return [scope, { error }]
          }))
          // Pages that already show their history keep it; only those need a toast if their read failed.
          const toast = failed.find(([scope, err]) => scope !== 'tasks' && current.history[scope] === 'ready' && !(err instanceof ConnectionError))?.[1]
          set({ history })
          if (current.status !== 'ready') set({ status: 'error', error: failed[0][1].message })
          else if (toast) set({ error: toast.message })
          return
        }
        setDisplayZone(data.timeZone)
        // The first load has just succeeded: forget why the previous attempts failed.
        set({ ...data, ...withHistory(data, new Map(parts)), history: Object.fromEntries(opened.map((x) => [x, 'ready'])), messageCounts: data.messageCounts ?? [], people: data.people.map((p) => ({ ...NO_CONTACT, ...p })), accounts: data.accounts ?? [], households: data.households ?? [], headcounts: data.headcounts ?? [], personLists: data.personLists ?? [], customFields: data.customFields ?? [], customValues: data.customValues ?? [], formCounts: data.formCounts ?? [], pathways: data.pathways ?? [], pathwayFollowUps: data.pathwayFollowUps ?? [], status: 'ready', ...(get().status !== 'ready' && { error: null }) })
      } catch (err) {
        if (outdated()) return
        const message = (err as Error).message
        // The pages still waiting for their history say why; the others keep what they show.
        const current = get().history
        set({ history: Object.fromEntries(opened.map((x) => [x, x === 'tasks' ? failedTasks('La liste des tâches doit être actualisée.') : current[x] ?? { error: message }])) })
        if (get().status !== 'ready') set({ status: 'error', error: message })
        // An interruption has its own notice (DataGate) and the reload is automatic.
        else if (!(err instanceof ConnectionError)) set({ error: message })
      }
    },
    openHistory: (scope) => {
      opened = [...opened, scope]
      void get().readHistory(scope)
      return () => {
        opened = opened.toSpliced(opened.indexOf(scope), 1)
        if (!opened.includes(scope)) {
          latestRead.delete(scope)
          retryTogether.delete(scope)
          set((s) => ({ history: { ...s.history, [scope]: undefined } }))
        }
      }
    },
    readHistory: async (scope) => {
      if (retryTogether.has(scope)) return get().load()
      const before = loads
      const tasks = get().tasks
      const request = Symbol()
      latestRead.set(scope, request)
      // A `load` started since reads it too, and more recently; a closed page no longer needs it.
      const outdated = () => loads !== before || latestRead.get(scope) !== request || !opened.includes(scope)
      set((s) => ({ history: { ...s.history, [scope]: undefined } }))
      try {
        const part = await api.history(scope)
        if (outdated()) return
        if (scope === 'tasks' && get().tasks !== tasks) return get().readHistory(scope)
        set((s) => ({ ...withHistory(s, new Map([[scope, part]])), history: { ...s.history, [scope]: 'ready' } }))
      } catch (err) {
        if (!outdated()) set((s) => ({ history: { ...s.history, [scope]: { error: (err as Error).message } } }))
      }
    },
    clear: () => set({ ...EMPTY, status: 'idle', error: null, history: {} }),
    dismissError: () => set({ error: null }),
  }
}
