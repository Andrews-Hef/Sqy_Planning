/** Clés d'accès pour d'autres outils : forme, fin de validité, refus, débit, et rien de plus que les champs prévus. */
import 'reflect-metadata'
import type { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { ThrottlerModule } from '@nestjs/throttler'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { THROTTLING } from '../auth/auth.module'
import { hashToken } from '../auth/tokens'
import { today } from '../calendar/rules'
import { addDays } from '../common/days'
import { ExternalContentService, ExternalController } from '../external/external.controller'
import { externalAnnouncementsWhere, isExpired, keyHashIn, newKey, periodWhere, toApiKey, toExternalEvent, toExternalService, unrecordedUse } from '../external/rules'
import { PrismaService } from '../prisma/prisma.service'

describe('règles des clés', () => {
  it('32 octets au hasard, reconnaissable, et seule l’empreinte part en base', () => {
    const { secret, columns } = newKey()
    expect(secret).toMatch(/^rsb_[A-Za-z0-9_-]{43}$/)
    expect(columns).toEqual({ keyHash: hashToken(secret), prefix: secret.slice(0, 10) })
    expect(newKey().secret).not.toBe(secret)
  })

  it('ne lit la clé que dans un en-tête bien formé', () => {
    const { secret, columns } = newKey()
    expect(keyHashIn(`Bearer ${secret}`)).toBe(columns.keyHash)
    for (const header of [undefined, '', secret, `Basic ${secret}`, `Bearer ${secret}x`, `Bearer ${secret.slice(4)}`, `Bearer  ${secret}`, `Bearer ${secret} x`, 'Bearer a.b.c', [`Bearer ${secret}`]]) expect(keyHashIn(header), String(header)).toBeUndefined()
  })

  it('le dernier jour compte encore', () => {
    const end = new Date('2027-03-31')
    expect([isExpired(end, '2027-03-30'), isExpired(end, '2027-03-31'), isExpired(end, '2027-04-01'), isExpired(null, '2099-01-01')]).toEqual([false, false, true, false])
  })

  it('la dernière utilisation s’écrit au plus une fois par heure', () => {
    expect(unrecordedUse(new Date('2027-01-01T12:00:00Z'))).toEqual({ OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: new Date('2027-01-01T11:00:00Z') } }] })
  })

  it('depuis ce matin à l’heure de l’église, sur 90 jours', () => {
    // 00:30 in Paris on 2 January; then, in summer time, midnight is one hour earlier in UTC.
    expect(periodWhere(new Date('2027-01-01T23:30:00Z'))).toEqual({ gte: new Date('2027-01-01T23:00:00Z'), lt: new Date('2027-04-01T22:00:00Z') })
  })

  it('annonces acceptées, du site, en cours, sans les sujets de prière', () => {
    const d = new Date('2027-01-02')
    expect(externalAnnouncementsWhere('2027-01-02')).toEqual({ status: 'accepted', channels: { has: 'site' }, startDate: { lte: d }, endDate: { gte: d }, kind: 'information' })
  })

  it('champ par champ : ce que la ligne contient en plus ne sort pas', () => {
    const secret = { id: 'i', keyHash: 'empreinte', series: 'note interne', registrationQuestion: 'allergies', assignments: [{ person: 'Ada' }], items: [{ leadName: 'Ada' }] }
    const start = new Date('2027-01-02T10:00:00Z')
    expect(toExternalEvent({ ...secret, title: 'Repas', start, durationMin: 90, location: 'Salle', description: null, categoryChoice: { name: 'Communauté' } })).toEqual({
      title: 'Repas', category: 'Communauté', start: '2027-01-02T10:00:00.000Z', end: '2027-01-02T11:30:00.000Z', location: 'Salle', description: '',
    })
    expect(toExternalService({ ...secret, title: 'Culte', date: start, serviceType: { name: 'Culte du sabbat' } })).toEqual({ title: 'Culte', type: 'Culte du sabbat', start: '2027-01-02T10:00:00.000Z' })
    const row = { ...secret, name: 'Site', contents: ['events' as const], prefix: 'rsb_abcdef', createdAt: start, endDate: null, lastUsedAt: null }
    expect(JSON.stringify(toApiKey(row))).not.toContain('empreinte')
  })
})

describe('routes /external', () => {
  const key = newKey()
  const MAX = THROTTLING as { throttlers: { limit: number }[] }
  let app: INestApplication
  let base: string
  let row: { id: string; contents: string[]; endDate: Date | null } | null
  const findUnique = vi.fn(async ({ where }: { where: { keyHash: string } }) => (where.keyHash === key.columns.keyHash ? row : null))
  const updateMany = vi.fn(async () => ({ count: 1 }))

  beforeEach(async () => {
    vi.clearAllMocks()
    row = { id: 'k1', contents: ['events'], endDate: null }
    const empty = { findMany: async () => [] }
    const prisma = { apiKey: { findUnique, updateMany }, calendarEvent: empty, plan: empty, announcement: empty, $transaction: (read: (tx: unknown) => unknown) => read(prisma) }
    const module = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot(THROTTLING)],
      controllers: [ExternalController],
      providers: [ExternalContentService, { provide: PrismaService, useValue: prisma }],
    }).compile()
    app = module.createNestApplication({ logger: false })
    await app.listen(0, '127.0.0.1')
    base = `${await app.getUrl()}/external`
  })
  afterEach(() => app.close())

  const get = async (path: string, secret?: string) => {
    const res = await fetch(`${base}/${path}`, { headers: secret ? { authorization: `Bearer ${secret}` } : {} })
    return { status: res.status, body: await res.text(), cache: res.headers.get('cache-control') }
  }

  it('n’ouvre que les contenus choisis, et ne laisse rien en mémoire sur le chemin', async () => {
    expect(await get('events', key.secret)).toEqual({ status: 200, body: '[]', cache: 'no-store' })
    expect((await get('services', key.secret)).status).toBe(403)
    expect((await get('announcements', key.secret)).status).toBe(403)
    expect(updateMany).toHaveBeenCalledTimes(1)
  })

  it('absente, mal écrite, inconnue, expirée ou retirée : la même réponse', async () => {
    const refusals = [await get('events'), await get('events', 'rsb_court'), await get('events', newKey().secret), await get(`events?key=${key.secret}`)]
    row = { id: 'k1', contents: ['events'], endDate: new Date(addDays(today(), -1)) }
    refusals.push(await get('events', key.secret))
    // An expired key does not tell what it used to open either.
    refusals.push(await get('services', key.secret))
    row = null
    refusals.push(await get('events', key.secret))
    for (const refusal of refusals) expect(refusal).toEqual(refusals[0])
    expect(refusals[0].status).toBe(401)
    expect(updateMany).not.toHaveBeenCalled()
  })

  it('au-delà de la limite par minute, plus aucune recherche de clé', async () => {
    const { limit } = MAX.throttlers[0]
    for (let i = 0; i < limit; i++) expect((await get('events', newKey().secret)).status).toBe(401)
    expect((await get('events', key.secret)).status).toBe(429)
    expect(findUnique).toHaveBeenCalledTimes(limit)
  })
})
