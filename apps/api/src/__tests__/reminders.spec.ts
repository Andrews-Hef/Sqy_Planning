import { createECDH, createPublicKey, verify } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { areDeviceKeys, authorization, encrypt, isPushAddress, pushKeys, wake } from '../reminders/push'
import { announcementsDay, reminderDue } from '../reminders/rules'

/** Made up for this test. */
const ENV = { PUSH_PRIVATE_KEY: '1f'.repeat(32), PUSH_CONTACT: 'https://exemple.fr' }
const ADDRESS = 'https://fcm.googleapis.com/fcm/send/appareil'
/** Example of RFC 8291, appendix A. */
const P256DH = 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'
const AUTH = 'BTBZMqHH6r4Tts7J_aSIgg'
const DEVICE = { endpoint: ADDRESS, p256dh: P256DH, auth: AUTH }

describe('quand rappeler', () => {
  // Saturday 9 January 2027, 10:00 in Paris.
  const date = new Date('2027-01-09T09:00:00Z')
  const at = (iso: string, status: 'pending' | 'confirmed' | 'declined') => reminderDue({ date, status }, new Date(iso))?.kind ?? null

  it('deux jours avant à 18 h, pendant une journée', () => {
    expect(at('2027-01-07T16:59:00Z', 'confirmed')).toBeNull()
    expect(at('2027-01-07T17:00:00Z', 'confirmed')).toBe('service')
    expect(at('2027-01-08T16:59:00Z', 'pending')).toBe('service')
    expect(at('2027-01-08T17:00:00Z', 'confirmed')).toBeNull()
  })

  it('cinq jours avant, seulement sans réponse ; jamais après un refus ni une fois commencé', () => {
    expect(at('2027-01-04T17:00:00Z', 'pending')).toBe('answer')
    expect(at('2027-01-04T17:00:00Z', 'confirmed')).toBeNull()
    for (const day of ['04', '07']) expect(at(`2027-01-${day}T17:00:00Z`, 'declined')).toBeNull()
    expect(at('2027-01-09T09:00:00Z', 'confirmed')).toBeNull()
  })

  it('garde 18 h malgré le changement d’heure', () => {
    // Clocks change on 28 March 2027.
    const monday = { date: new Date('2027-03-29T08:00:00Z'), status: 'confirmed' as const }
    expect(reminderDue(monday, new Date('2027-03-27T16:59:00Z'))).toBeNull()
    expect(reminderDue(monday, new Date('2027-03-27T17:00:00Z'))).toEqual({ kind: 'service', day: '2027-03-29' })
  })
})

describe('quand signaler une annonce', () => {
  it('de 9 h à 20 h, heure de l’église', () => {
    expect(announcementsDay(new Date('2027-01-09T07:59:00Z'))).toBeNull()
    expect(announcementsDay(new Date('2027-01-09T08:00:00Z'))).toBe('2027-01-09')
    expect(announcementsDay(new Date('2027-07-09T17:59:00Z'))).toBe('2027-07-09')
    expect(announcementsDay(new Date('2027-07-09T18:00:00Z'))).toBeNull()
  })
})

describe('notifications', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sans clé, pas de rappel ; mal réglé, un message clair', () => {
    expect(pushKeys({})).toBeNull()
    expect(pushKeys({ PUSH_PRIVATE_KEY: '', PUSH_CONTACT: '' })).toBeNull()
    expect(() => pushKeys({ PUSH_PRIVATE_KEY: 'abc', PUSH_CONTACT: ENV.PUSH_CONTACT })).toThrow('openssl')
    expect(() => pushKeys({ PUSH_PRIVATE_KEY: ENV.PUSH_PRIVATE_KEY })).toThrow('PUSH_CONTACT')
  })

  it('signe la demande pour ce service, avec la clé donnée aux navigateurs', () => {
    const keys = pushKeys(ENV)!
    const [, token, key] = /^vapid t=(\S+), k=(\S+)$/.exec(authorization(keys, ADDRESS, 1_800_000_000_000))!
    const [header, claims, signature] = token.split('.')
    const read = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString())
    expect(read(header)).toEqual({ typ: 'JWT', alg: 'ES256' })
    expect(read(claims)).toEqual({ aud: 'https://fcm.googleapis.com', exp: 1_800_043_200, sub: ENV.PUSH_CONTACT })
    const point = Buffer.from(key, 'base64url')
    expect([key, point.length, point[0]]).toEqual([keys.publicKey, 65, 4])
    const publicKey = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') } })
    expect(verify('sha256', Buffer.from(`${header}.${claims}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))).toBe(true)
  })

  it('n’appelle que les services des navigateurs', () => {
    for (const ok of [ADDRESS, 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-par02p.notify.windows.com/w/?token=x']) expect(isPushAddress(ok), ok).toBe(true)
    for (const no of ['http://fcm.googleapis.com/x', 'https://localhost/x', 'https://fcm.googleapis.com.exemple.fr/x', 'https://fcm.googleapis.com:8443/x', 'https://a@fcm.googleapis.com/x', 'https://exemple.fr/?fcm.googleapis.com', 'x', '', null, `${ADDRESS}${'x'.repeat(1000)}`]) expect(isPushAddress(no), String(no)).toBe(false)
  })

  it('chiffre comme l’exemple du standard', () => {
    const own = createECDH('prime256v1')
    own.setPrivateKey('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', 'base64url')
    expect(encrypt('When I grow up, I want to be a watermelon', P256DH, AUTH, own, Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url')).toString('base64url')).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    )
  })

  it('reconnaît les clés d’un appareil', () => {
    expect(areDeviceKeys(P256DH, AUTH)).toBe(true)
    expect(areDeviceKeys(`B${'A'.repeat(86)}`, AUTH)).toBe(false)
    expect(areDeviceKeys(P256DH, 'court')).toBe(false)
  })

  it('envoie le même poids pour tout, rien à un ancien appareil, et distingue un appareil parti d’une panne', async () => {
    const fetched = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 201 }))
    vi.stubGlobal('fetch', fetched)
    const keys = pushKeys(ENV)!
    expect(await wake(keys, DEVICE, 'service')).toBe('sent')
    expect(await wake(keys, DEVICE, 'announcement')).toBe('sent')
    expect(await wake(keys, { ...DEVICE, p256dh: null, auth: null }, 'service')).toBe('sent')
    const bodies = fetched.mock.calls.map(([, init]) => init.body as Buffer | undefined)
    expect(bodies.map((b) => b?.length)).toEqual([104, 104, undefined])
    expect(bodies[0]).not.toEqual(bodies[1])
    for (const [status, outcome] of [[410, 'gone'], [404, 'gone'], [403, 'failed'], [500, 'failed']] as const) {
      fetched.mockResolvedValueOnce(new Response(null, { status }))
      expect(await wake(keys, DEVICE, 'service')).toBe(outcome)
    }
    fetched.mockRejectedValueOnce(new TypeError('fetch failed'))
    expect(await wake(keys, DEVICE, 'service')).toBe('failed')
  })
})
