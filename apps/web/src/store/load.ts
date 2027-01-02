import type { BootstrapData, HistoryData, HistoryScope } from '@rassemble/shared'
import { api } from '../lib/api'
import { setDisplayZone } from '../lib/format'
import { ApiError, ConnectionError, isBusy } from '../lib/http'
import type { DepartmentRequestActions } from './departmentRequests'
import { pageData } from './history'
import type { PrivateMessagesActions } from './privateMessages'
import type { Slice } from './slice'
import { EMPTY } from './state'
import { currentAccess } from './useAuthStore'
import { useConnectionStore } from './useConnectionStore'

/** A member receives nothing of the others' fiches but their names. The status is not shown to them: anyone counts as active. */
const NAME_ONLY = { email: '', phone: '', address: '', city: '', status: 'membre' as const }

const DATA = Object.keys(EMPTY) as (keyof typeof EMPTY)[]

/** Read in full: the answer replaces these lists. One changed here meanwhile means the answer may be too old. */
function fullLists(scope: HistoryScope): (keyof HistoryData)[] {
  if (scope === 'tasks' || scope === 'announcements') return [scope]
  if (scope === 'pastoral') return ['pastoralNotes']
  if (scope.startsWith('groups/') || scope.startsWith('messages/')) return ['groupMessages', 'groupMeetings']
  if (scope.startsWith('pathways/') || scope.startsWith('people/')) return ['pathwayFollowUps']
  if (scope.startsWith('songs/') || scope.startsWith('plans/')) return ['songLyrics']
  if (scope.startsWith('events/')) return ['allocations']
  return []
}
const forbidden = (err: unknown) => err instanceof ApiError && err.status === 403
const missingGroup = (scope: HistoryScope, err: unknown) => scope.startsWith('messages/') && err instanceof ApiError && err.status === 404

/** A refresh may have just removed the user from a group, or the group itself. */
function readPart(scope: HistoryScope, data: Pick<BootstrapData, 'groups' | 'currentUserId'>): Promise<Partial<HistoryData>> {
  if (scope.startsWith('messages/')) {
    const groupId = scope.slice('messages/'.length)
    if (!data.groups.some((g) => g.id === groupId && g.memberIds.includes(data.currentUserId))) return Promise.resolve({ groupMessages: [] })
  }
  return api.history(scope)
}

// A 404 for a portal discussion means the group itself is no longer visible.
function withoutGroups(data: BootstrapData, hidden: Set<string>) {
  const keep = (row: { groupId: string }) => !hidden.has(row.groupId)
  return {
    groups: data.groups.filter((g) => !hidden.has(g.id)),
    groupMessages: data.groupMessages.filter(keep),
    groupMeetings: data.groupMeetings.filter(keep),
    groupLinks: data.groupLinks.filter(keep),
    files: data.files.filter((f) => !f.groupId || !hidden.has(f.groupId)),
    groupRequests: data.groupRequests.filter(keep),
  }
}

/** Replace every list, including fields omitted by a less privileged bootstrap. */
function snapshot(data: BootstrapData, parts: ReadonlyMap<HistoryScope, Partial<HistoryData>>) {
  return {
    ...EMPTY, ...data, ...pageData(data, parts),
    people: data.people.map((p) => ({ ...NAME_ONLY, ...p })),
    statuses: data.statuses ?? [], accounts: data.accounts ?? [], accountRequests: data.accountRequests ?? [], apiKeys: data.apiKeys ?? [], accessRoles: data.accessRoles ?? [], permissions: data.permissions ?? [],
    households: data.households ?? [], headcounts: data.headcounts ?? [], personLists: data.personLists ?? [],
    customFields: data.customFields ?? [], customValues: data.customValues ?? [], formCounts: data.formCounts ?? [],
    automations: data.automations ?? [],
    pathways: data.pathways ?? [],
  }
}

export interface LoadActions {
  /** Load (or reload) everything the user may see. */
  load: () => Promise<void>
  /** A page shows this part of the history: reads it, now and with every `load`. Returns the function to close it. See `useHistory`. */
  openHistory: (scope: HistoryScope) => () => void
  /** Reads it again after a failure. */
  readHistory: (scope: HistoryScope) => Promise<void>
  /** Number of `load` started. */
  loadCount: () => number
  clear: () => void
  dismissError: () => void
}

export const loadActions: Slice<LoadActions, Pick<DepartmentRequestActions, 'refreshRequests'> & Pick<PrivateMessagesActions, 'refreshPrivateMessages'>> = ({ set, get }) => {
  /** What the open pages show, one entry per page. */
  let opened: HistoryScope[] = []
  /** Number of `load` started: each one reads the history of the open pages again. */
  let loads = 0
  // Opening the same history on two successive pages must not let the first reply replace the second.
  // A number identifies a refresh, a symbol an individual read still in flight.
  const latestRead = new Map<HistoryScope, number | symbol>()
  const retryTogether = new Set<HistoryScope>()

  // Keep the last complete list visible, but do not use it to confirm a loss after a failed refresh.
  const failedTasks = (error: string) => {
    const last = get().history.tasks
    retryTogether.add('tasks')
    return { error, stale: last === 'ready' || !!last?.stale }
  }

  return {
    load: async () => {
      const userId = currentAccess()?.user.id
      if (get().requestPage) void get().refreshRequests()
      void get().refreshPrivateMessages()
      let loadId = ++loads
      let baseline = get()
      // Whatever was saved here meanwhile: the answer may have been read before it, and this screen is not told of its own changes.
      const writesOvertook = () => DATA.some((key) => get()[key] !== baseline[key])
      // Only the latest refresh for this session can replace the snapshot.
      const outdated = () => loads !== loadId || currentAccess()?.user.id !== userId
      // Automatic retries keep the current screen instead of blinking.
      const { interrupted, busy, setBusy } = useConnectionStore.getState()
      if (get().status !== 'ready' && !interrupted && !busy) set({ status: 'loading' })
      try {
        let data = await api.bootstrap()
        if (outdated()) return
        const current = get()
        const permissions = data.permissions ?? []
        const rightsChanged = current.status === 'ready' && (
          current.permissions.length !== permissions.length || current.permissions.some((permission) => !permissions.includes(permission)) ||
          (!!current.accounts.length && !data.accounts?.length)
        )
        if (rightsChanged && writesOvertook()) {
          // The snapshot includes a write already superseded locally. Discard both and reread.
          get().clear()
          return get().load()
        }
        if (rightsChanged) {
          // An old page may have an in-flight read or no longer be allowed at all. Discard its old data now.
          loadId = ++loads
          latestRead.clear()
          retryTogether.clear()
          setDisplayZone(data.timeZone)
          set({ ...snapshot(data, new Map()), history: {}, status: 'ready', error: null })
          baseline = get()
        }
        const read = new Map<HistoryScope, Partial<HistoryData>>()
        const failures = new Map<HistoryScope, Error>()
        const hidden = new Set<string>()
        // Again for the pages opened meanwhile: nothing they show may be missing from what is set below.
        for (let left = opened; left.length > 0 && !outdated(); left = opened.filter((x) => !read.has(x) && !failures.has(x))) {
          await Promise.all([...new Set(left)].map(async (scope) => {
            if (fullLists(scope).length) latestRead.set(scope, loadId)
            try {
              read.set(scope, await readPart(scope, data))
            } catch (err) {
              if (missingGroup(scope, err)) {
                hidden.add(scope.slice('messages/'.length))
                read.set(scope, { groupMessages: [] })
              } else failures.set(scope, err as Error)
            }
          }))
        }
        if (outdated()) return
        // A confirmed write or a newer page may have overtaken a full-list read.
        setBusy([...failures.values()].some(isBusy))
        const superseded = opened.some((scope) => fullLists(scope).length > 0 && latestRead.get(scope) !== loadId)
        if (writesOvertook() || superseded) return get().load()
        // The group may have disappeared while its page was closing.
        if (hidden.size) data = { ...data, ...withoutGroups(data, hidden) }
        retryTogether.clear()
        const parts = [...read].filter(([scope]) => opened.includes(scope))
        const failed = [...failures].filter(([scope]) => opened.includes(scope))
        if (failed.length > 0 && (rightsChanged || [...failures.values()].some(forbidden))) {
          // A denied history must never keep privileged rows from a previous snapshot visible.
          setDisplayZone(data.timeZone)
          for (const [scope] of failed) retryTogether.add(scope)
          set({ ...snapshot(data, new Map(parts)), history: Object.fromEntries(opened.map((scope) => [scope,
            failures.has(scope) ? { error: failures.get(scope)!.message } : 'ready',
          ])), status: 'ready', error: null })
          return
        }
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
          const toast = failed.find(([scope, err]) => scope !== 'tasks' && history[scope] === 'ready' && !(err instanceof ConnectionError))?.[1]
          // An unrelated read failure must never preserve membership or private data after departure.
          const lost = new Set(current.groups?.filter((g) => g.memberIds.includes(current.currentUserId) &&
            !data.groups?.some((next) => next.id === g.id && next.memberIds.includes(data.currentUserId))).map((g) => g.id))
          if (lost.size) {
            set({ history, ...withoutGroups(current, lost), groups: data.groups, groupRequests: data.groupRequests, groupLinks: data.groupLinks, files: data.files })
          } else set({ history })
          if (current.status !== 'ready') set({ status: 'error', error: failed[0][1].message })
          else if (toast && !(busy && isBusy(toast))) set({ error: toast.message })
          return
        }
        setDisplayZone(data.timeZone)
        // The first load has just succeeded: forget why the previous attempts failed.
        set({ ...snapshot(data, new Map(parts)), history: Object.fromEntries(opened.map((x) => [x, 'ready'])), status: 'ready', ...(get().status !== 'ready' && { error: null }) })
      } catch (err) {
        if (outdated()) return
        setBusy(isBusy(err))
        const message = (err as Error).message
        // The pages still waiting for their history say why; the others keep what they show.
        const current = get().history
        set({ history: Object.fromEntries(opened.map((x) => [x, x === 'tasks' ? failedTasks('La liste des tâches doit être actualisée.') : current[x] ?? { error: message }])) })
        if (get().status !== 'ready') set({ status: 'error', error: message })
        // An interruption has its own notice (DataGate) and the reload is automatic. Too busy: said once, not at each new try.
        else if (!(err instanceof ConnectionError) && !(busy && isBusy(err))) set({ error: message })
      }
    },
    openHistory: (scope) => {
      opened = [...opened, scope]
      void get().readHistory(scope)
      return () => {
        opened = opened.toSpliced(opened.indexOf(scope), 1)
        if (!opened.includes(scope)) {
          // An in-flight 404 still invalidates the preview after the page closes.
          if (typeof latestRead.get(scope) !== 'symbol') latestRead.delete(scope)
          retryTogether.delete(scope)
          set((s) => ({ history: { ...s.history, [scope]: undefined } }))
        }
      }
    },
    readHistory: async (scope) => {
      if (retryTogether.has(scope)) return get().load()
      const before = loads
      const start = get()
      const request = Symbol()
      latestRead.set(scope, request)
      // A `load` started since reads it too, and more recently; a closed page no longer needs it.
      const superseded = () => loads !== before || latestRead.get(scope) !== request
      set((s) => ({ history: { ...s.history, [scope]: undefined } }))
      try {
        const part = await readPart(scope, get())
        if (superseded() || !opened.includes(scope)) return
        if (fullLists(scope).some((list) => get()[list] !== start[list])) return get().readHistory(scope)
        set((s) => ({ ...pageData(s, new Map([[scope, part]])), history: { ...s.history, [scope]: 'ready' } }))
      } catch (err) {
        if (superseded()) return
        // A confidential group may have disappeared since the previews were fetched.
        if (missingGroup(scope, err)) {
          set(withoutGroups(get(), new Set([scope.slice('messages/'.length)])))
          return get().load()
        }
        if (forbidden(err)) {
          // Drop the previously authorised snapshot before fetching one under the current rights.
          get().clear()
          return get().load()
        }
        if (opened.includes(scope)) set((s) => ({ history: { ...s.history, [scope]: { error: (err as Error).message } } }))
      } finally {
        if (latestRead.get(scope) === request) latestRead.delete(scope)
      }
    },
    loadCount: () => loads,
    clear: () => {
      loads++
      useConnectionStore.getState().setBusy(false)
      latestRead.clear()
      retryTogether.clear()
      set({ ...EMPTY, status: 'idle', error: null, history: {}, requestDesk: undefined, requestSettings: undefined, requestError: undefined, requestPage: undefined, requestRead: undefined, privatePage: undefined })
    },
    dismissError: () => set({ error: null }),
  }
}
