import { sessionKey } from './sessionKey'
import { useAppStore } from '../store/useAppStore'
import { adoptStoredSession, SESSION_KEY, useAuthStore } from '../store/useAuthStore'
import { useViewAsStore } from '../store/useViewAsStore'

/** Keeps the tabs of this browser on the same session. Called once, before the first render. */
export function setupSession() {
  // `key` is null when the whole storage was cleared.
  window.addEventListener('storage', (e) => {
    if (e.key === SESSION_KEY || e.key === null) adoptStoredSession()
  })
  // A tab frozen in the background misses these events.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') adoptStoredSession()
  })
  // Never show one user's data to the next one, even when another tab switches directly from one to the other.
  useAuthStore.subscribe(({ session }, previous) => {
    if (sessionKey(session?.user) === sessionKey(previous.session?.user)) return
    useViewAsStore.getState().leave()
    useAppStore.getState().clear()
  })
  // Same for « Voir comme »: nothing of the super-admin stays for the person seen, nor the other way round.
  useViewAsStore.subscribe(({ view }, previous) => {
    if (view !== previous.view) useAppStore.getState().clear()
  })
}
