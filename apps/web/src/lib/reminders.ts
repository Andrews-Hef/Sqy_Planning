import type { ReminderDevice } from '@rassemble/shared'
import { useAuthStore } from '../store/useAuthStore'
import { isInstalled, phonePlatform } from './install'

/** unsupported: no notification possible here. install: only once on the home screen (iPhone). blocked: refused in the browser. */
export type DeviceState = 'unsupported' | 'install' | 'blocked' | 'off' | 'on'

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** undefined when no service worker is registered (development). */
const registration = () => navigator.serviceWorker.getRegistration()

export const fromBase64url = (text: string) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))

/** Subscribed with another key, a device would never receive anything. */
export const sameKey = (key: ArrayBuffer | null | undefined, publicKey: string) => {
  const [a, b] = [new Uint8Array(key ?? []), fromBase64url(publicKey)]
  return a.length === b.length && a.every((byte, i) => byte === b[i])
}

const describe = (subscription: PushSubscription): ReminderDevice => {
  const { keys } = subscription.toJSON()
  return { endpoint: subscription.endpoint, p256dh: keys?.p256dh ?? '', auth: keys?.auth ?? '' }
}

export async function deviceState(publicKey: string): Promise<{ state: DeviceState; device?: ReminderDevice }> {
  if (!supported()) return { state: phonePlatform(navigator) === 'ios' && !isInstalled() ? 'install' : 'unsupported' }
  const worker = await registration()
  if (!worker) return { state: 'unsupported' }
  if (Notification.permission === 'denied') return { state: 'blocked' }
  const current = await worker.pushManager.getSubscription()
  return current && sameKey(current.options.applicationServerKey, publicKey) ? { state: 'on', device: describe(current) } : { state: 'off' }
}

/** Asks the browser, which asks the person. Returns this device, or null when they refuse. */
export async function subscribeDevice(publicKey: string): Promise<ReminderDevice | null> {
  if ((await Notification.requestPermission()) !== 'granted') return null
  const worker = await registration()
  if (!worker) return null
  await (await worker.pushManager.getSubscription())?.unsubscribe()
  return describe(await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64url(publicKey) }))
}

export async function unsubscribeDevice() {
  if (!supported()) return
  await (await (await registration())?.pushManager.getSubscription())?.unsubscribe()
}

/** Whoever signs in next on this device must not receive the reminders of the previous person. The server forgets the address at the next sending. */
export function setupReminders() {
  useAuthStore.subscribe((now, before) => {
    if (before.session && now.session?.user.id !== before.session.user.id) void unsubscribeDevice().catch(() => {})
  })
}
