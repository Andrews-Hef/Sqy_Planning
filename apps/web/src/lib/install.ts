import { create } from 'zustand'

/** Chrome's install prompt (Android, desktop). Not in TypeScript's DOM types. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<unknown>
}

/** Set when the browser lets us open its own install dialog. */
export const useInstallPrompt = create<{ prompt: InstallPromptEvent | null }>(() => ({ prompt: null }))

/** Install prompt and offline page (public/sw.js). Called once, before the first render: the event may come early. */
export function setupInstall() {
  window.addEventListener('beforeinstallprompt', (e) => useInstallPrompt.setState({ prompt: e as InstallPromptEvent }))
  window.addEventListener('appinstalled', () => useInstallPrompt.setState({ prompt: null }))
  // Not in development: it would only get in the way of Vite.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {})
  }
}

export type PhonePlatform = 'ios' | 'android'

/** Which install steps to show; null on a computer. */
export function phonePlatform({ userAgent, maxTouchPoints }: { userAgent: string; maxTouchPoints: number }): PhonePlatform | null {
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'ios'
  // iPadOS presents itself as a Mac, but no Mac has a touch screen.
  if (/Macintosh/.test(userAgent) && maxTouchPoints > 1) return 'ios'
  if (/Android/.test(userAgent)) return 'android'
  return null
}

/** Already opened from the home screen icon. */
export function isInstalled() {
  return window.matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true)
}
