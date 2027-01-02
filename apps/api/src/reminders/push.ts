/**
 * Notifications sur un appareil (Web Push). Le message est une seule lettre, chiffrée : service, annonce ou message privé. Google,
 * Apple ou Mozilla apprennent seulement qu'un appareil est à réveiller. Les textes, les mêmes pour tous, sont dans
 * apps/web/public/sw.js. Signed request: VAPID, RFC 8292. Encryption: RFC 8291.
 */
import { createCipheriv, createECDH, createPrivateKey, ECDH, hkdfSync, randomBytes, sign, type KeyObject } from 'node:crypto'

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

/** One letter each, so that the length says nothing. Read by sw.js. */
export const MESSAGE = { service: 's', announcement: 'a', message: 'm' } as const
export type MessageKind = keyof typeof MESSAGE

/** `p256dh` and `auth`: null on a device known before messages had a content. */
export interface Device {
  endpoint: string
  p256dh: string | null
  auth: string | null
}

/** True for the two keys a browser gives: a point of the curve, and 16 bytes. */
export function areDeviceKeys(p256dh: string, auth: string): boolean {
  if (!/^[\w-]{87}$/.test(p256dh) || !/^[\w-]{22}$/.test(auth)) return false
  try {
    ECDH.convertKey(p256dh, 'prime256v1', 'base64url')
    return true
  } catch {
    return false
  }
}

const RECORD_SIZE = 4096

/** Body only this device can read. `own` and `salt` are new each time; tests give them. */
export function encrypt(text: string, p256dh: string, auth: string, own = newKey(), salt = randomBytes(16)): Buffer<ArrayBuffer> {
  const theirs = Buffer.from(p256dh, 'base64url')
  const ours = own.getPublicKey()
  const derive = (secret: Uint8Array, by: Uint8Array, info: string | Buffer, length: number) => Buffer.from(hkdfSync('sha256', secret, by, info, length))
  const secret = derive(own.computeSecret(theirs), Buffer.from(auth, 'base64url'), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, ours]), 32)
  const cipher = createCipheriv('aes-128-gcm', derive(secret, salt, 'Content-Encoding: aes128gcm\0', 16), derive(secret, salt, 'Content-Encoding: nonce\0', 12))
  const size = Buffer.alloc(5)
  size.writeUInt32BE(RECORD_SIZE)
  size[4] = ours.length
  // 2: the last record, and the only one.
  return Buffer.concat([salt, size, ours, cipher.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()])
}

function newKey() {
  const key = createECDH('prime256v1')
  key.generateKeys()
  return key
}

/** gone: the person turned notifications off, or removed the app. */
export type PushOutcome = 'sent' | 'gone' | 'failed'

export async function wake(keys: PushKeys, { endpoint, p256dh, auth }: Device, kind: MessageKind): Promise<PushOutcome> {
  try {
    const headers = { authorization: authorization(keys, endpoint), ttl: String(KEPT_S), urgency: 'normal' }
    const content = p256dh && auth ? { headers: { ...headers, 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream' }, body: encrypt(MESSAGE[kind], p256dh, auth) } : { headers }
    const res = await fetch(endpoint, { method: 'POST', ...content, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) })
    await res.body?.cancel()
    if (res.ok) return 'sent'
    return res.status === 404 || res.status === 410 ? 'gone' : 'failed'
  } catch {
    return 'failed'
  }
}
