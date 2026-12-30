import { useState } from 'react'
import { changedFields, changesSince, startAgain } from './changes'

/**
 * For a form that stays on the page instead of closing. `saved` follows what everyone saves, `current` is
 * what the form would send. Each time `saved` moves, `restart` receives the fields changed here and not saved
 * yet: it keeps them in the form and fills in all the others again.
 */
export function useOpenForm<T extends object>(saved: T, current: T, restart: (waiting: (keyof T)[]) => void) {
  /** What the form started from. */
  const [opened, setOpened] = useState(saved)
  const changes = changesSince(opened, current)
  const { start, waiting } = startAgain(opened, current, saved)
  if (Object.keys(changedFields(opened, start)).length) {
    setOpened(start)
    restart(waiting)
  }
  return {
    changes,
    dirty: Object.keys(changes.previous ?? {}).length > 0,
    /** Call it once `changes` are saved. */
    settle: () => setOpened((o) => ({ ...o, ...changedFields(opened, current) })),
  }
}
