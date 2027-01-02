/**
 * Clés d'accès pour d'autres outils, par les vraies routes : qui les gère, ce qu'elles lisent, ce qui reste en base et au journal.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run external.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import { Logger } from '@nestjs/common'
import type { ApiKey, BootstrapData, CreatedApiKey, ExternalAnnouncement, ExternalEvent, ExternalService } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PERMISSIONS } from '../access-roles/rules'
import { hashToken } from '../auth/tokens'
import { today } from '../calendar/rules'
import { addDays } from '../common/days'
import { PERIOD_DAYS } from '../external/rules'
import { zonedInstant } from '../groups/rules'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const CONTENTS = ['events', 'services', 'announcements']
/** What must never come out: names, and what is written for the team only. */
const PRIVATE = `prive_${RUN}`

describe.skipIf(!url)('clés d’accès, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  const sent: string[] = []

  const create = async (more: object = {}) => {
    const id = randomUUID()
    sent.push(id)
    const res = await api.call<CreatedApiKey>('admin', 'POST', '/api-keys', { id, name: RUN, contents: CONTENTS, ...more })
    expect(res.status, res.text).toBe(201)
    return { ...res.data, secret: res.data.secret! }
  }
  const read = <T = { message: string }>(secret: string, content: string) => api.callAs<T[]>(secret, 'GET', `/external/${content}`)
  const at = (days: number, time = '10:00') => zonedInstant(addDays(today(), days), time)
  const day = (days: number) => new Date(addDays(today(), days))

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    const { prisma } = api
    const who = await api.newPerson(PRIVATE)
    const event = { category: 'communaute', durationMin: 90, location: 'Salle', description: 'Ouvert à tous', registrationQuestion: PRIVATE }
    for (const [title, start] of [['hier', at(-1)], ['ce matin', at(0, '00:00')], ['bientôt', at(3)], ['dernier jour', at(PERIOD_DAYS - 1)], ['trop loin', at(PERIOD_DAYS, '00:00')]] as const) {
      await prisma.calendarEvent.create({ data: { ...event, title: `${RUN} ${title}`, start, registrations: { create: { personId: who, seats: 1, answer: PRIVATE, status: 'confirmed' } } } })
    }
    const type = await prisma.serviceType.create({ data: { name: RUN, defaultTime: '10:00' } })
    const team = await prisma.team.create({ data: { name: `${RUN} équipe`, tag: RUN, positions: ['Chant'], leaderId: who } })
    for (const [title, date] of [['passé', at(-1)], ['à venir', at(4)]] as const) {
      await prisma.plan.create({
        data: {
          serviceTypeId: type.id, title: `${RUN} ${title}`, series: PRIVATE, date,
          items: { create: { position: 0, kind: 'item', title: PRIVATE, durationMin: 5, personId: who, leadName: PRIVATE, technicalNotes: PRIVATE } },
          assignments: { create: { personId: who, teamId: team.id, position: 'Chant' } },
        },
      })
    }
    const announcement = { body: 'Texte', startDate: day(-1), endDate: day(1), contact: PRIVATE, authorId: who, status: 'accepted' as const, channels: ['site' as const], rejectionReason: PRIVATE }
    for (const [title, more] of [
      ['publiée', {}],
      ['en attente', { status: 'pending' }],
      ['refusée', { status: 'rejected' }],
      ['portail', { channels: ['portail', 'culte'] }],
      ['finie', { endDate: day(-1) }],
      ['pas encore', { startDate: day(1) }],
      ['prière', { kind: 'priere' }],
    ] as const) await prisma.announcement.create({ data: { ...announcement, title: `${RUN} ${title}`, ...more, channels: 'channels' in more ? [...more.channels] : announcement.channels } })
  })
  afterAll(async () => {
    const { prisma } = api
    const titled = { where: { title: { startsWith: RUN } } }
    await prisma.apiKey.deleteMany({ where: { name: RUN } })
    await prisma.creation.deleteMany({ where: { id: { in: sent } } })
    await prisma.announcement.deleteMany(titled)
    await prisma.calendarEvent.deleteMany(titled)
    await prisma.plan.deleteMany(titled)
    await prisma.team.deleteMany({ where: { name: { startsWith: RUN } } })
    await prisma.serviceType.deleteMany({ where: { name: RUN } })
    await prisma.accessRole.deleteMany({ where: { name: RUN } })
    await api.stop()
  })

  it('lit ce qui est à venir ou publié, champ par champ, sans aucun nom ni note', async () => {
    const { secret } = await create()
    const mine = <T extends { title: string }>(rows: T[]) => rows.filter((r) => r.title.startsWith(RUN))
    const events = await read<ExternalEvent>(secret, 'events')
    const services = await read<ExternalService>(secret, 'services')
    const announcements = await read<ExternalAnnouncement>(secret, 'announcements')
    for (const { status, text } of [events, services, announcements]) {
      expect(status, text).toBe(200)
      expect(text).not.toContain('prive_')
    }
    expect(mine(events.data).map((e) => e.title)).toEqual(['ce matin', 'bientôt', 'dernier jour'].map((t) => `${RUN} ${t}`))
    const { name: category } = await api.prisma.eventCategory.findUniqueOrThrow({ where: { id: 'communaute' } })
    expect(mine(events.data)[1]).toEqual({ title: `${RUN} bientôt`, category, start: at(3).toISOString(), end: at(3, '11:30').toISOString(), location: 'Salle', description: 'Ouvert à tous' })
    expect(mine(services.data)).toEqual([{ title: `${RUN} à venir`, type: RUN, start: at(4).toISOString() }])
    expect(mine(announcements.data)).toEqual([{ title: `${RUN} publiée`, body: 'Texte', location: '', audience: '', link: '' }])
  })

  it('en base : l’empreinte et le début, jamais la clé ; l’empreinte ne sort pas', async () => {
    const { apiKey, secret } = await create({ contents: ['events'] })
    const row = await api.prisma.apiKey.findUniqueOrThrow({ where: { id: apiKey.id } })
    expect(row).toMatchObject({ keyHash: hashToken(secret), prefix: secret.slice(0, 10), lastUsedAt: null })
    expect(JSON.stringify([row, await api.prisma.creation.findUnique({ where: { id: apiKey.id } })])).not.toContain(secret)
    const boot = await api.call<BootstrapData>('admin', 'GET', '/bootstrap')
    expect(boot.data.apiKeys).toContainEqual(apiKey)
    expect(boot.text).not.toContain(secret)
    expect(boot.text).not.toContain(row.keyHash)
  })

  it('journal : création et retrait, avec l’identifiant seulement ; rien dans les messages du serveur', async () => {
    const logged: unknown[] = []
    const spies = (['log', 'warn', 'error'] as const).map((level) => vi.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => void logged.push(args)))
    const { apiKey, secret } = await create()
    await read(secret, 'events')
    await api.call('admin', 'DELETE', `/api-keys/${apiKey.id}`)
    await read(secret, 'events')
    await api.journalWritten()
    for (const spy of spies) spy.mockRestore()
    const lines = await api.prisma.journalEntry.findMany({ where: { objectId: apiKey.id }, orderBy: { id: 'asc' } })
    expect(lines).toMatchObject([{ type: 'apiKey', action: 'create' }, { type: 'apiKey', action: 'delete' }])
    expect(JSON.stringify([lines, logged])).not.toContain(secret.slice(4))
  })

  it('retirée ou expirée : refusée à la requête suivante, comme une clé inconnue', async () => {
    const removed = await create()
    const expired = await create({ endDate: today() })
    expect((await read(removed.secret, 'events')).status).toBe(200)
    // Its last day still counts.
    expect((await read(expired.secret, 'events')).status).toBe(200)
    expect((await api.call('admin', 'DELETE', `/api-keys/${removed.apiKey.id}`)).status).toBe(204)
    await api.prisma.apiKey.update({ where: { id: expired.apiKey.id }, data: { endDate: day(-1) } })
    const unknown = await read(`rsb_${'x'.repeat(43)}`, 'events')
    expect(unknown.status).toBe(401)
    expect(await read(removed.secret, 'events')).toEqual(unknown)
    expect(await read(expired.secret, 'events')).toEqual(unknown)
  })

  it('dernière utilisation : notée une fois, puis de nouveau après une heure', async () => {
    const { apiKey, secret } = await create()
    const lastUse = async () => (await api.prisma.apiKey.findUniqueOrThrow({ where: { id: apiKey.id } })).lastUsedAt!.getTime()
    await read(secret, 'events')
    const first = await lastUse()
    await read(secret, 'services')
    expect(await lastUse()).toBe(first)
    await api.prisma.apiKey.update({ where: { id: apiKey.id }, data: { lastUsedAt: new Date(first - 3_700_000) } })
    await read(secret, 'events')
    expect(await lastUse()).toBeGreaterThanOrEqual(first)
  })

  it('une clé n’ouvre rien d’autre, même pas la liste des clés', async () => {
    const { apiKey, secret } = await create()
    for (const [method, path] of [['GET', '/bootstrap'], ['GET', '/me/data'], ['GET', '/people/export'], ['GET', '/history/events'], ['GET', '/journal'], ['POST', '/api-keys'], ['DELETE', `/api-keys/${apiKey.id}`]]) {
      expect((await api.callAs(secret, method, path)).status, path).toBe(401)
    }
  })

  it('un membre et un responsable qui a tous les droits délégués ne voient ni ne gèrent les clés', async () => {
    const { apiKey } = await create()
    const personId = await api.newPerson('Responsable')
    const delegated = await api.signIn(personId, 'member')
    await api.prisma.user.update({ where: { personId }, data: { accessRoles: { create: { name: RUN, permissions: [...PERMISSIONS] } } } })
    const member = await api.signIn(await api.newPerson('Membre'), 'member')
    for (const token of [member, delegated]) {
      expect((await api.callAs(token, 'POST', '/api-keys', { id: randomUUID(), name: RUN, contents: CONTENTS })).status).toBe(403)
      expect((await api.callAs(token, 'DELETE', `/api-keys/${apiKey.id}`)).status).toBe(403)
      const boot = await api.callAs<{ apiKeys?: ApiKey[] }>(token, 'GET', '/bootstrap')
      expect(boot.data).not.toHaveProperty('apiKeys')
      expect(boot.text).not.toContain(apiKey.prefix)
    }
  })

  it('refuse un nom vide, aucun contenu, un contenu inconnu et une fin passée', async () => {
    const refusal = (more: object) => api.call<{ message: string | string[] }>('admin', 'POST', '/api-keys', { id: randomUUID(), name: RUN, contents: ['events'], ...more })
    for (const [more, message] of [
      [{ name: ' ' }, 'Donnez un nom à la clé.'],
      [{ contents: [] }, 'Choisissez au moins un contenu.'],
      [{ contents: ['people'] }, 'Contenus ouverts'],
      [{ endDate: '2027-02-30' }, 'Date de fin invalide.'],
      [{ endDate: addDays(today(), -1) }, 'La date de fin est déjà passée.'],
    ] as const) {
      const res = await refusal(more)
      expect(res.status, res.text).toBe(400)
      expect(res.text).toContain(message)
    }
  })
})
