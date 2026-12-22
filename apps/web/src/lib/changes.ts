const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** What a form changed, and what these fields held when it opened: the API refuses to overwrite somebody else's change. */
export type Changes<T> = Partial<T> & { previous?: Partial<T> }

/** The fields of `next` that differ from `opened`, the data as it was when the form opened. */
export function changedFields<T extends object>(opened: T, next: Partial<T>): Partial<T> {
  return Object.fromEntries(Object.entries(next).filter(([field, value]) => !same(value, opened[field as keyof T]))) as Partial<T>
}

/** To send instead of the whole form: two admins changing different fields both keep their work. */
export function changesSince<T extends object>(opened: T, next: Partial<T>): Changes<T> {
  const changes = changedFields(opened, next)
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
