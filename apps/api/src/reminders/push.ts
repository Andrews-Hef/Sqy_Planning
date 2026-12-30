/**
 * Notifications sur un appareil (Web Push), sans aucun contenu : le service de Google, d'Apple ou de Mozilla
 * apprend seulement qu'un appareil est à réveiller. Le texte, le même pour tous, est dans apps/web/public/sw.js.
 * Without content nothing is to be encrypted: a signed request (VAPID, RFC 8292) is enough.
 */
import { createECDH, createPrivateKey, sign, type KeyObject } from 'node:crypto'

const TOKEN_LIFE_S = 12 * 3600
/** The push service gives up after that: the reminder would come too late. */
const KEPT_S = 24 * 3600
const TIMEOUT_MS = 10_000

/**
 * The services of the browsers. The address comes from the device: without this list, anyone signed in
 * could have the server call any address, its own network included.
 */
const SERVICES = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /^[a-z0-9-]+\.notify\.windows\.com$/]

export function isPushAddress(address: unknown): address is string {
  if (typeof address !== 'string' || address.length > 1000 || !URL.canParse(address)) return false
  const { protocol, hostname, port, username, password } = new URL(address)
  return protocol === 'https:' && !port && !username && !password && SERVICES.some((s) => s.test(hostname))
}

export interface PushKeys {
  /** Given to the browsers, base64url. */
  publicKey: string
  privateKey: KeyObject
  /** https: or mailto: address where a push service can reach whoever runs the site. */
  contact: string
}

/** From the environment. null: reminders are off. Throws when only half set, or badly. */
export function pushKeys(env: Record<string, string | undefined> = process.env): PushKeys | null {
  const { PUSH_PRIVATE_KEY: secret, PUSH_CONTACT: contact } = env
  if (!secret && !contact) return null
  if (!secret || !/^[0-9a-f]{64}$/i.test(secret)) throw new Error('PUSH_PRIVATE_KEY doit être le résultat de : openssl rand -hex 32')
  if (!contact || !/^(https:\/\/|mailto:)\S+$/.test(contact)) throw new Error('PUSH_CONTACT doit être une adresse https:// ou mailto:')
  const curve = createECDH('prime256v1')
  curve.setPrivateKey(secret, 'hex')
  const point = curve.getPublicKey()
  const text = (b: Buffer) => b.toString('base64url')
  const privateKey = createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: text(Buffer.from(secret, 'hex')), x: text(point.subarray(1, 33)), y: text(point.subarray(33)) } })
  return { publicKey: text(point), privateKey, contact }
}

/** Proves to a push service that the request comes from this site. */
export function authorization({ publicKey, privateKey, contact }: PushKeys, address: string, now = Date.now()): string {
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const content = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(address).origin, exp: Math.floor(now / 1000) + TOKEN_LIFE_S, sub: contact })}`
  const signature = sign('sha256', Buffer.from(content), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')
  return `vapid t=${content}.${signature}, k=${publicKey}`
}

/** gone: the person turned notifications off, or removed the app. */
export type PushOutcome = 'sent' | 'gone' | 'failed'

export async function wake(keys: PushKeys, address: string): Promise<PushOutcome> {
  try {
    const res = await fetch(address, { method: 'POST', headers: { authorization: authorization(keys, address), ttl: String(KEPT_S), urgency: 'normal' }, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) })
    await res.body?.cancel()
    if (res.ok) return 'sent'
    return res.status === 404 || res.status === 410 ? 'gone' : 'failed'
  } catch {
    return 'failed'
  }
}
