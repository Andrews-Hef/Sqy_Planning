/**
 * Répartition des inscrits par bus, chambre ou table, par les vraies routes et sur une vraie base.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run allocations.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { Allocation, AutoPlacement, BootstrapData, CalendarEvent, HistoryData, Registration } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { YEAR } from './future'
import { startApi, type Who } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`

describe.skipIf(!url)('répartition des inscrits, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>

  beforeAll(async () => {
    api = await startApi(url!, RUN)
  })
  afterAll(async () => {
    await api.prisma.calendarEvent.deleteMany({ where: { title: RUN } })
    await api.prisma.household.deleteMany({ where: { name: RUN } })
    await api.stop()
  })

  const send = <T = { message: string }>(method: string, path: string, body?: unknown, who: Who = 'admin') => api.call<T>(who, method, path, body)
  const slot = (name: string, capacity?: number) => ({ id: randomUUID(), name, capacity })

  const newEvent = async (capacity?: number) => {
    const { data } = await send<CalendarEvent>('POST', '/events', { title: RUN, category: 'communaute', start: `${YEAR}-01-05T09:00:00.000Z`, durationMin: 60, checkInEnabled: false, registration: { capacity: capacity ?? null, maxPerSignup: 5, question: '' } })
    return data.id
  }
  const signUp = async (eventId: string, seats = 1, personId?: string) => {
    const res = await send<Registration>('POST', `/events/${eventId}/registrations`, { personId: personId ?? (await api.newPerson()), seats })
    expect(res.status, res.text).toBe(201)
    return res.data
  }
  const newSplit = async (eventId: string, slots: object[], name = 'Bus') => {
    const res = await send<Allocation>('POST', `/events/${eventId}/allocations`, { name, slots })
    expect(res.status, res.text).toBe(201)
    return res.data
  }
  const put = <T = Allocation>(split: Allocation, registrationId: string, slotId: string | null) => send<T>('PUT', `/allocations/${split.id}/placements/${registrationId}`, { slotId })
  const auto = async (split: Allocation) => (await send<AutoPlacement>('POST', `/allocations/${split.id}/auto`)).data
  const read = async (eventId: string) => (await send<HistoryData>('GET', `/history/events/${eventId}`)).data.allocations!

  it('se place à la main, au-delà des places si on veut, et se lit avec les inscriptions', async () => {
    const eventId = await newEvent()
    const [a, b] = [await signUp(eventId, 2), await signUp(eventId, 2)]
    const [bus1, bus2] = [slot('Bus 1', 2), slot('Bus 2')]
    const split = await newSplit(eventId, [bus1, bus2])
    expect((await put(split, a.id, bus1.id)).status).toBe(200)
    expect((await put(split, b.id, bus1.id)).status).toBe(200)
    await put(split, b.id, bus2.id)
    expect(await read(eventId)).toMatchObject([{ name: 'Bus', shown: false, slots: [{ name: 'Bus 1', capacity: 2 }, { name: 'Bus 2' }] }])
    expect((await read(eventId))[0].placements).toEqual([{ registrationId: a.id, slotId: bus1.id }, { registrationId: b.id, slotId: bus2.id }])
    expect((await put(split, b.id, null)).data.placements).toEqual([{ registrationId: a.id, slotId: bus1.id }])
    // Not a member's business.
    expect((await send('PUT', `/allocations/${split.id}/placements/${a.id}`, { slotId: null }, 'member')).status).toBe(403)
    expect((await send('GET', `/history/events/${eventId}`, undefined, 'member')).status).toBe(403)
  })

  it('refuse la liste d’attente et l’inscription d’un autre événement, puis reprend qui est confirmé', async () => {
    const eventId = await newEvent(1)
    const [first, waiting] = [await signUp(eventId), await signUp(eventId)]
    const other = await signUp(await newEvent())
    const bus = slot('Bus 1')
    const split = await newSplit(eventId, [bus])
    expect(await put(split, waiting.id, bus.id)).toMatchObject({ status: 400, data: { message: expect.stringContaining('liste d’attente') } })
    expect(await put(split, other.id, bus.id)).toMatchObject({ status: 400, data: { message: expect.stringContaining('autre événement') } })
    expect((await put(split, first.id, randomUUID())).status).toBe(404)
    expect(await auto(split)).toMatchObject({ placed: 1, unplaced: 0, placements: [{ registrationId: first.id }] })
    // Cancelled: its place is freed, and the next one is confirmed, still to be placed.
    await send('DELETE', `/registrations/${first.id}`)
    expect((await read(eventId))[0].placements).toEqual([])
    expect(await auto(split)).toMatchObject({ placed: 1, placements: [{ registrationId: waiting.id }] })
  })

  it('répartit automatiquement : foyers ensemble, sans dépasser, et dit combien restent', async () => {
    const eventId = await newEvent()
    const [parent, child] = [await api.newPerson('parent'), await api.newPerson('enfant')]
    await send('POST', '/households', { name: RUN, members: [{ personId: parent, role: 'adulte' }, { personId: child, role: 'enfant' }] })
    const alone = await signUp(eventId, 2)
    const family = [await signUp(eventId, 1, parent), await signUp(eventId, 2, child)]
    const big = await signUp(eventId, 5)
    const [bus1, bus2] = [slot('Bus 1', 3), slot('Bus 2', 2)]
    const result = await auto(await newSplit(eventId, [bus1, bus2]))
    expect(result).toMatchObject({ placed: 5, unplaced: 5 })
    const at = (r: Registration) => result.placements.find((p) => p.registrationId === r.id)?.slotId
    expect([...family, alone, big].map(at)).toEqual([bus1.id, bus1.id, bus2.id, undefined])
  })

  it('demande confirmation avant de retirer des personnes placées', async () => {
    const eventId = await newEvent()
    const a = await signUp(eventId)
    const [bus1, bus2] = [slot('Bus 1'), slot('Bus 2')]
    const split = await newSplit(eventId, [bus1, bus2])
    await put(split, a.id, bus1.id)
    const change = (body: object) => send<Allocation & { loss?: number }>('PATCH', `/allocations/${split.id}`, body)
    // An empty slot goes without asking.
    expect((await change({ slots: [bus1] })).status).toBe(200)
    expect(await change({ slots: [bus2] })).toMatchObject({ status: 409, data: { loss: 1 } })
    expect((await change({ slots: [bus2], confirmedLoss: 1 })).data).toMatchObject({ slots: [{ name: 'Bus 2' }], placements: [] })
    await put(split, a.id, bus2.id)
    expect(await send('DELETE', `/allocations/${split.id}`)).toMatchObject({ status: 409, data: { loss: 1 } })
    expect((await send('DELETE', `/allocations/${split.id}?confirmedLoss=1`)).status).toBe(204)
    expect(await read(eventId)).toEqual([])
  })

  it('ne montre à un inscrit que son propre emplacement, des répartitions montrées', async () => {
    const eventId = await newEvent()
    const mine = await signUp(eventId, 1, api.ids.member)
    const other = await signUp(eventId)
    const [bus1, bus2, room] = [slot('Bus 1'), slot('Bus 2'), slot('Chambre secrète')]
    const bus = await newSplit(eventId, [bus1, bus2])
    const rooms = await newSplit(eventId, [room], 'Chambres')
    await put(bus, mine.id, bus1.id)
    await put(bus, other.id, bus2.id)
    await put(rooms, mine.id, room.id)
    const seen = async () => {
      const { data, text } = await send<BootstrapData>('GET', '/bootstrap', undefined, 'member')
      return { places: data.myPlaces!.filter((p) => p.registrationId === mine.id || p.registrationId === other.id), text }
    }
    expect((await seen()).places).toEqual([])
    await send('PATCH', `/allocations/${bus.id}`, { shown: true })
    const { places, text } = await seen()
    expect(places).toEqual([{ registrationId: mine.id, allocation: 'Bus', slot: 'Bus 1' }])
    for (const secret of ['Bus 2', 'Chambre secrète', other.id]) expect(text).not.toContain(secret)
  })

  it('cinq répartitions au plus, soixante emplacements au plus', async () => {
    const eventId = await newEvent()
    const answers = await Promise.all(Array.from({ length: 7 }, (_, i) => send('POST', `/events/${eventId}/allocations`, { name: `R${i}`, slots: [slot('x')] })))
    expect(answers.map((a) => a.status).sort()).toEqual([201, 201, 201, 201, 201, 400, 400])
    const many = await send<{ message: string[] }>('POST', `/events/${await newEvent()}/allocations`, { name: 'x', slots: Array.from({ length: 61 }, () => slot('x')) })
    expect(many).toMatchObject({ status: 400, data: { message: [expect.stringContaining('60 emplacements au plus')] } })
  })

  it('deux placements au même instant, et un emplacement retiré pendant un placement', async () => {
    const eventId = await newEvent()
    const a = await signUp(eventId)
    for (let round = 0; round < 5; round++) {
      const [bus1, bus2] = [slot('Bus 1'), slot('Bus 2')]
      const split = await newSplit(eventId, [bus1, bus2])
      const both = await Promise.all([put(split, a.id, bus1.id), put(split, a.id, bus2.id)])
      expect(both.map((r) => r.status)).toEqual([200, 200])
      expect((await api.prisma.allocationPlacement.findMany({ where: { allocationId: split.id } })).length).toBe(1)
      const [removed, placed] = await Promise.all([send('PATCH', `/allocations/${split.id}`, { slots: [bus1], confirmedLoss: 1 }), put<{ message: string }>(split, a.id, bus2.id)])
      // One after the other, whichever came first: never a server error.
      expect([200, 409]).toContain(removed.status)
      expect([200, 404]).toContain(placed.status)
      await api.prisma.allocation.delete({ where: { id: split.id } })
    }
  })
})
