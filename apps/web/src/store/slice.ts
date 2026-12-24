import type { CalendarEvent, Plan } from '@rassemble/shared'
import { ApiError, ConnectionError } from '../lib/http'
import type { State } from './state'

export type SetState = (change: Partial<State> | ((s: State) => Partial<State>)) => void
/** `load` reads everything again: any domain may need it. */
export type GetState<Own = unknown> = () => State & { load: () => Promise<void>; loadCount: () => number } & Own

/** What the store hands to each domain. */
interface Tools<Own> {
  set: SetState
  get: GetState<Own>
  sync: ReturnType<typeof syncWith>
  answering: ReturnType<typeof answeringWith>
}

/**
 * The actions of one domain, which reaches the others through `get`, never by importing them.
 *
 * Two kinds of writes. Those behind a form return a promise: nothing changes on screen before the API has
 * accepted, and a refusal rejects, so that the form can say why and keep what was typed (see `useSave`).
 * The others (a click: delete, move, tick) are optimistic: see `sync`.
 */
export type Slice<Own, Dependencies = unknown> = (tools: Tools<Own & Dependencies>) => Own

export const uid = () => crypto.randomUUID()

/** JSON drops `undefined`: send `null` for keys explicitly cleared in a patch. */
export const nullify = <T extends object>(patch: T) =>
  Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === undefined ? null : v])) as T

/** A copy of the list with this item added or replaced: a realtime reload may have brought it already. */
export const put = <T extends { id: string }>(list: T[], item: T): T[] => (list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item])

/** Writes what someone else may have changed meanwhile (a form being answered, a pathway). Refused: show it as it is now. */
export const answeringWith = (get: GetState) => async <T>(request: Promise<T>): Promise<T> => {
  try {
    return await request
  } catch (err) {
    if (err instanceof ApiError) await get().load()
    throw err
  }
}

/** The order of the API. */
export const byDate = (a: Plan, b: Plan) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)
export const byStart = (a: CalendarEvent, b: CalendarEvent) => a.start.localeCompare(b.start)

/**
 * The local state is already updated (optimistic). Send the change; adopt the
 * server's version when it returns one; on failure, tell the user and resync. With nothing to adopt, a `load`
 * started meanwhile may have read the data before the change: read them again.
 */
export const syncWith = (set: SetState, get: GetState) => <T>(request: Promise<T>, reconcile?: (result: T) => void) => {
  const loadsBefore = get().loadCount()
  request.then(
    (result) => {
      if (reconcile) reconcile(result)
      else if (get().loadCount() !== loadsBefore) void get().load()
    },
    (err: Error) => {
      const lost = err instanceof ConnectionError
      set({ error: lost ? 'Connexion interrompue : la modification n’est peut-être pas enregistrée.' : err.message || 'La modification n’a pas pu être enregistrée.' })
      void get().load()
    },
  )
}
