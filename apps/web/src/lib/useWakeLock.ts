import { useEffect } from 'react'

/** Keeps the screen on while `active`, where the browser can. A refusal (low battery…) changes nothing. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | undefined
    let stopped = false
    // The browser gives the lock up when the page is hidden: asked again when it comes back.
    const request = async () => {
      if (document.visibilityState !== 'visible') return
      const given = await navigator.wakeLock.request('screen').catch(() => undefined)
      if (stopped) void given?.release().catch(() => undefined)
      else lock = given
    }
    void request()
    document.addEventListener('visibilitychange', request)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', request)
      void lock?.release().catch(() => undefined)
    }
  }, [active])
}
