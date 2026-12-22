import { useEffect } from 'react'
import { useAppStore } from '../store/useAppStore'
import { useConnectionStore } from '../store/useConnectionStore'

const FIRST_DELAY_MS = 2_000
const MAX_DELAY_MS = 60_000

/**
 * Wait before attempt `n` (0-based): doubles up to a minute. `random` (0 to 1) spreads it
 * by ±25 %, so that every open tab doesn't come back on the server at the same instant.
 */
export const retryDelay = (n: number, random = Math.random()) => Math.min(FIRST_DELAY_MS * 2 ** n, MAX_DELAY_MS) * (0.75 + random / 2)

/** Repeats `attempt`, one at a time and further and further apart, until `stop()`. `now()` skips the wait. */
export function startRetrying(attempt: () => Promise<void>) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let attempts = 0
  let running = false
  let stopped = false

  const schedule = () => {
    timer = setTimeout(now, retryDelay(attempts))
  }
  const now = async () => {
    if (running || stopped) return
    clearTimeout(timer)
    running = true
    await attempt()
    running = false
    attempts++
    if (!stopped) schedule()
  }
  schedule()

  return {
    now,
    stop: () => {
      stopped = true
      clearTimeout(timer)
    },
  }
}

/** While the connection is interrupted, reloads the data until the API answers again. */
export function useReconnect() {
  const interrupted = useConnectionStore((s) => s.interrupted)

  useEffect(() => {
    if (!interrupted) return
    const retry = startRetrying(() => useAppStore.getState().load())
    window.addEventListener('online', retry.now)
    return () => {
      window.removeEventListener('online', retry.now)
      retry.stop()
    }
  }, [interrupted])

  return interrupted
}
