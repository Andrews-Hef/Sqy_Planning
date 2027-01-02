/**
 * Rappels aux bénévoles, contre une vraie base et par les routes. Aucun service extérieur n'est appelé.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run reminders.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { ReminderChoices, ReminderSettings } from '@rassemble/shared'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import * as push from '../reminders/push'
import { RemindersService } from '../reminders/reminders.service'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const address = (name: string) => `https://fcm.googleapis.com/fcm/send/${RUN}-${name}`
/** Example of RFC 8291. */
const KEYS = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }
/** Saturday, 10:00 in Paris. */
const DATE = new Date('2037-01-10T09:00:00Z')
const TWO_DAYS_BEFORE = new Date('2037-01-08T17:05:00Z')
const FIVE_DAYS_BEFORE = new Date('2037-01-05T17:05:00Z')

describe.skipIf(!url)('rappels, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let service: RemindersService
  let place: { planId: string; teamId: string }
  let woken: string[] = []
  let kinds: push.MessageKind[] = []
  let outcome: push.PushOutcome = 'sent'

  beforeAll(async () => {
    vi.stubEnv('PUSH_PRIVATE_KEY', '1f'.repeat(32))
    vi.stubEnv('PUSH_CONTACT', 'https://exemple.fr')
    vi.spyOn(push, 'wake').mockImplementation(async (_keys, to, kind) => {
      woken.push(to.endpoint)
      kinds.push(kind)
      return outcome
    })
    api = await startApi(url!, RUN)
    service = new RemindersService(api.prisma)
    const type = await api.prisma.serviceType.create({ data: { name: RUN, defaultTime: '10:00' } })
    const plan = await api.prisma.plan.create({ data: { serviceTypeId: type.id, title: RUN, date: DATE } })
    const team = await api.prisma.team.create({ data: { name: RUN, tag: RUN, positions: ['Son'] } })
    place = { planId: plan.id, teamId: team.id }
  })
  beforeEach(async () => {
    woken = []
    kinds = []
    outcome = 'sent'
    await api.prisma.assignment.deleteMany({ where: { planId: place.planId } })
    await api.prisma.reminderDevice.deleteMany({ where: { endpoint: { contains: RUN } } })
  })
  afterAll(async () => {
    await api.prisma.plan.deleteMany({ where: { title: RUN } })
    await api.prisma.team.deleteMany({ where: { name: RUN } })
    await api.prisma.serviceType.deleteMany({ where: { name: RUN } })
    await api.stop()
    vi.restoreAllMocks()
  })

  const assign = (status: 'pending' | 'confirmed' | 'declined', personId = api.ids.member) => api.prisma.assignment.create({ data: { ...place, personId, position: 'Son', status } })
  const turnOn = (name: string, who: 'admin' | 'member' = 'member', choices: Partial<ReminderChoices> = {}) => api.call<ReminderChoices>(who, 'PUT', '/reminders/devices', { endpoint: address(name), ...KEYS, ...choices })

  it('un seul rappel par service, sur chaque appareil ; un autre si le culte change de jour', async () => {
    await assign('confirmed')
    expect(await service.send(TWO_DAYS_BEFORE)).toBe(0)
    for (const name of ['tel', 'ordi', 'tel']) expect((await turnOn(name)).status).toBe(200)

    // The first round had nobody to tell, and used nothing up.
    expect(await service.send(TWO_DAYS_BEFORE)).toBe(1)
    expect(woken.sort()).toEqual([address('ordi'), address('tel')])
    expect(await service.send(TWO_DAYS_BEFORE)).toBe(0)
    // Two at once: still only one.
    await api.prisma.reminderSent.deleteMany({ where: { assignment: { planId: place.planId } } })
    expect((await Promise.all([service.send(TWO_DAYS_BEFORE), service.send(TWO_DAYS_BEFORE)])).sort()).toEqual([0, 1])

    const week = 7 * 24 * 3600_000
    await api.prisma.plan.update({ where: { id: place.planId }, data: { date: new Date(DATE.getTime() + week) } })
    expect(await service.send(new Date(TWO_DAYS_BEFORE.getTime() + week))).toBe(1)
    await api.prisma.plan.update({ where: { id: place.planId }, data: { date: DATE } })
  })

  it('demande une réponse à qui n’a pas répondu, laisse tranquille qui a refusé', async () => {
    await turnOn('membre')
    await turnOn('admin', 'admin')
    await assign('pending')
    await assign('declined', api.ids.admin)
    expect(await service.send(FIVE_DAYS_BEFORE)).toBe(1)
    expect(await service.send(TWO_DAYS_BEFORE)).toBe(1)
    expect(woken).toEqual([address('membre'), address('membre')])
  })

  it('oublie un appareil parti, garde celui d’une panne', async () => {
    await turnOn('tel')
    await assign('confirmed')
    outcome = 'failed'
    await service.send(TWO_DAYS_BEFORE)
    expect(await api.prisma.reminderDevice.count({ where: { endpoint: address('tel') } })).toBe(1)
    await api.prisma.reminderSent.deleteMany({ where: { assignment: { planId: place.planId } } })
    outcome = 'gone'
    await service.send(TWO_DAYS_BEFORE)
    expect(await api.prisma.reminderDevice.count({ where: { endpoint: address('tel') } })).toBe(0)
  })

  it('chacun gère ses appareils ; un appareil suit la dernière personne connectée ; dix au plus', async () => {
    expect((await api.call<ReminderSettings>('member', 'GET', '/reminders')).data).toEqual({ publicKey: service.keys!.publicKey })
    expect((await api.call('member', 'PUT', '/reminders/devices', { endpoint: 'https://localhost/x', ...KEYS })).status).toBe(400)
    expect((await api.call('member', 'PUT', '/reminders/devices', { endpoint: address('x'), p256dh: 'x', auth: 'x' })).status).toBe(400)
    const owners = async () => (await api.prisma.reminderDevice.findMany({ where: { endpoint: { contains: RUN } }, select: { user: { select: { personId: true } } } })).map((d) => d.user.personId)

    await turnOn('partagé')
    await api.call('admin', 'POST', '/reminders/devices/remove', { endpoint: address('partagé') })
    expect(await owners()).toEqual([api.ids.member])
    await turnOn('partagé', 'admin')
    expect(await owners()).toEqual([api.ids.admin])
    for (let i = 0; i < 2; i++) expect(await api.call('admin', 'POST', '/reminders/devices/remove', { endpoint: address('partagé') })).toMatchObject({ status: 200, data: { on: false } })
    expect(await owners()).toEqual([])

    for (let i = 0; i < 12; i++) await turnOn(`n${i}`)
    expect(await owners()).toHaveLength(10)
  })

  it('une annonce se signale une fois, de jour, et seulement à qui l’a demandé', async () => {
    await turnOn('services')
    expect((await turnOn('annonces', 'admin', { services: false, announcements: true })).data).toEqual({ services: false, announcements: true, messages: false })
    // Opened again without a choice: nothing is lost.
    expect((await turnOn('annonces', 'admin')).data).toEqual({ services: false, announcements: true, messages: false })
    const announce = (over: object = {}) =>
      api.prisma.announcement.create({ data: { title: RUN, body: 'x', contact: 'x', startDate: new Date('2037-01-10'), endDate: new Date('2037-01-12'), channels: ['portail'], status: 'accepted', ...over } })
    try {
      await announce()
      await announce({ status: 'pending' })
      await announce({ channels: ['site'] })
      await announce({ startDate: new Date('2037-01-11') })
      await announce({ startDate: new Date('2037-01-01'), endDate: new Date('2037-01-09') })
      expect(await service.sendAnnouncements(new Date('2037-01-10T07:59:00Z'))).toBe(0)
      expect((await Promise.all([service.sendAnnouncements(DATE), service.sendAnnouncements(DATE)])).sort()).toEqual([0, 1])
      expect([woken, kinds]).toEqual([[address('annonces')], ['announcement']])
      // The next day: the one that was still to come.
      const tomorrow = new Date(DATE.getTime() + 24 * 3600_000)
      expect(await service.sendAnnouncements(tomorrow)).toBe(1)
      expect(await service.sendAnnouncements(tomorrow)).toBe(0)

      await assign('confirmed', api.ids.admin)
      expect(await service.send(TWO_DAYS_BEFORE)).toBe(0)
    } finally {
      await api.prisma.announcement.deleteMany({ where: { title: RUN } })
    }
  })
})
