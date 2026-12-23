/** The database does not keep the order of the keys of an object. */
const sorted = (_key: string, value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null, sorted) === JSON.stringify(b ?? null, sorted)

/** What a form changed, and what these fields held when it opened: the API refuses to overwrite somebody else's change. */
export type Changes<T> = Partial<T> & { previous?: Partial<T> }

/** The fields of `next` that differ from `opened`, the data as it was when the form opened. */
export function changedFields<T extends object>(opened: T, next: Partial<T>): Partial<T> {
  return Object.fromEntries(Object.entries(next).filter(([field, value]) => !same(value, opened[field as keyof T]))) as Partial<T>
}

/**
 * To send instead of the whole form: two admins changing different fields both keep their work.
 * `linked`: groups of fields that only make sense together (a day and its times). As soon as one of them is
 * changed, the whole group is sent, so that what is saved is what one person saw, never a mix of two.
 */
export function changesSince<T extends object>(opened: T, next: Partial<T>, linked: (keyof T)[][] = []): Changes<T> {
  const changed = changedFields(opened, next)
  const together = linked.filter((fields) => fields.some((field) => field in changed)).flat()
  const changes = { ...changed, ...(Object.fromEntries(together.map((field) => [field, next[field]])) as Partial<T>) }
  const previous = Object.fromEntries(Object.keys(changes).map((field) => [field, opened[field as keyof T] ?? null])) as Partial<T>
  return { ...changes, previous }
}

/**
 * For a form that stays open while `saved` follows what everyone saves. `waiting`: the fields changed in
 * the form and not saved yet. `start`: the new starting point; only these fields keep the old one.
 */
export function startAgain<T extends object>(opened: T, current: T, saved: T): { start: T; waiting: (keyof T)[] } {
  const waiting = Object.keys(changedFields(saved, changedFields(opened, current))) as (keyof T)[]
  return { start: { ...saved, ...Object.fromEntries(waiting.map((field) => [field, opened[field]])) }, waiting }
}
