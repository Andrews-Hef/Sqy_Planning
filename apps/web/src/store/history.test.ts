import type { BootstrapData, CheckIn, Donation, GroupMessage, HistoryData } from '@rassemble/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api'
import { withHistory } from './history'
import { useAppStore } from './useAppStore'

const gift = (id: string, amount = 10): Donation => ({ id, amount, fund: 'offrandes', method: 'cheque', date: '2026-01-04T10:00:00.000Z', recurring: false })
const arrival = (id: string, eventId = 'e'): CheckIn => ({ id, personId: `p-${id}`, eventId, eventName: 'Culte', date: '2026-01-04T10:00:00.000Z' })
const nothing: HistoryData = { checkIns: [], groupMessages: [], groupMeetings: [], donations: [], plans: [] }
const bootstrap = (more: Partial<BootstrapData> = {}) => ({ timeZone: 'Europe/Paris', people: [], ...nothing, ...more }) as unknown as BootstrapData

/** A request answered when the test says so. */
function later<T>() {
  let answer!: (value: T) => void
  const promise = new Promise<T>((resolve) => (answer = resolve))
  return { promise, answer }
}
const settled = () => new Promise((resolve) => setTimeout(resolve))
const state = useAppStore.getState
let close: (() => void)[] = []
const open = (scope: Parameters<ReturnType<typeof state>['openHistory']>[0]) => close.push(state().openHistory(scope))

beforeEach(() => {
  state().clear()
  useAppStore.setState({ status: 'ready' })
})
afterEach(() => {
  close.forEach((f) => f())
  close = []
  vi.restoreAllMocks()
})

describe('withHistory', () => {
  it('garde l’ordre lu, remplace ce qui était déjà là et garde le reste', () => {
    const data = { ...nothing, donations: [gift('a', 1), gift('en-cours')] }
    expect(withHistory(data, [{ donations: [gift('b'), gift('a', 2)] }, { checkIns: [arrival('c')] }])).toEqual({
      ...nothing,
      donations: [gift('b'), gift('a', 2), gift('en-cours')],
      checkIns: [arrival('c')],
    })
  })
})

describe('historique d’une page', () => {
  it('se lit à l’ouverture', async () => {
    vi.spyOn(api, 'history').mockResolvedValue({ donations: [gift('a')] })
    open('donations')
    expect(state().history.donations).toBeUndefined()
    await settled()
    expect(state().history.donations).toBe('ready')
    expect(state().donations).toEqual([gift('a')])
  })

  it('dit pourquoi il manque, puis se relit à la demande', async () => {
    const read = vi.spyOn(api, 'history').mockRejectedValueOnce(new Error('Panne d’essai.'))
    open('donations')
    await settled()
    expect(state().history.donations).toEqual({ error: 'Panne d’essai.' })
    read.mockResolvedValue({ donations: [gift('a')] })
    await state().readHistory('donations')
    expect(state().history.donations).toBe('ready')
  })

  it('suit le temps réel : ajouts et suppressions, sans repasser par le chargement', async () => {
    const read = vi.spyOn(api, 'history').mockResolvedValue({ checkIns: [arrival('a'), arrival('b')] })
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap())
    open('events/e')
    await settled()
    read.mockResolvedValue({ checkIns: [arrival('b'), arrival('c')] })
    const seen: unknown[] = []
    const stop = useAppStore.subscribe((s) => seen.push(s.history['events/e']))
    await state().load()
    stop()
    expect(state().checkIns.map((c) => c.id)).toEqual(['b', 'c'])
    expect(new Set(seen)).toEqual(new Set(['ready']))
  })

  it('page fermée : plus rien n’est relu, et sa part disparaît au rechargement', async () => {
    const read = vi.spyOn(api, 'history').mockResolvedValue({ donations: [gift('a')] })
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap({ donations: [gift('à moi')] }))
    open('donations')
    await settled()
    close.pop()!()
    await state().load()
    expect(read).toHaveBeenCalledTimes(1)
    expect(state().donations).toEqual([gift('à moi')])
    expect(state().history.donations).toBeUndefined()
  })

  it('page ouverte pendant un rechargement : sa part n’est pas perdue', async () => {
    const data = later<BootstrapData>()
    vi.spyOn(api, 'bootstrap').mockReturnValue(data.promise)
    vi.spyOn(api, 'history').mockResolvedValue({ donations: [gift('a')] })
    const loading = state().load()
    open('donations')
    await settled()
    data.answer(bootstrap())
    await loading
    expect(state().donations).toEqual([gift('a')])
    expect(state().history.donations).toBe('ready')
  })

  it('une réponse plus ancienne que le rechargement ne ramène pas ce qui a été supprimé', async () => {
    const old = later<Partial<HistoryData>>()
    vi.spyOn(api, 'history').mockReturnValueOnce(old.promise).mockResolvedValue({ donations: [gift('b')] })
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap())
    open('donations')
    await state().load()
    old.answer({ donations: [gift('supprimé'), gift('b')] })
    await settled()
    expect(state().donations).toEqual([gift('b')])
  })

  it('rechargement raté : la page qui attendait le dit, celle qui était prête garde ses données', async () => {
    const never = later<Partial<HistoryData>>()
    vi.spyOn(api, 'history').mockImplementation((scope) => (scope === 'donations' ? Promise.resolve({ donations: [gift('a')] }) : never.promise))
    vi.spyOn(api, 'bootstrap').mockRejectedValue(new Error('Panne d’essai.'))
    open('donations')
    await settled()
    open('events/e')
    await state().load()
    expect(state().history).toEqual({ donations: 'ready', 'events/e': { error: 'Panne d’essai.' } })
    expect(state().donations).toEqual([gift('a')])
    expect(state().error).toBe('Panne d’essai.')
  })

  it('historique en attente : en cas d’échec du rechargement, la page seule indique l’erreur', async () => {
    const pending = later<Partial<HistoryData>>()
    const read = vi.spyOn(api, 'history').mockReturnValueOnce(pending.promise).mockRejectedValueOnce(new Error('Historique indisponible.'))
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap())
    open('donations')
    await state().load()
    expect(state().history.donations).toEqual({ error: 'Historique indisponible.' })
    expect(state().error).toBeNull()
    expect(state().status).toBe('ready')
    read.mockResolvedValue({ donations: [gift('a')] })
    await state().readHistory('donations')
    expect(state().history.donations).toBe('ready')
    expect(state().donations).toEqual([gift('a')])
  })

  it('historique déjà affiché : en cas d’échec du rechargement, une notification reste nécessaire', async () => {
    const read = vi.spyOn(api, 'history').mockResolvedValueOnce({ donations: [gift('a')] }).mockRejectedValueOnce(new Error('Historique indisponible.'))
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap())
    open('donations')
    await settled()
    await state().load()
    expect(read).toHaveBeenCalledTimes(2)
    expect(state().history.donations).toBe('ready')
    expect(state().donations).toEqual([gift('a')])
    expect(state().error).toBe('Historique indisponible.')
  })

  it('un historique prêt échoue : pas de mélange entre une ancienne présence et une liste à jour', async () => {
    useAppStore.setState({ checkIns: [arrival('supprimée')] })
    const pending = later<Partial<HistoryData>>()
    vi.spyOn(api, 'history')
      .mockResolvedValueOnce({ donations: [gift('a')] })
      .mockReturnValueOnce(pending.promise)
      .mockRejectedValueOnce(new Error('Dons indisponibles.'))
      .mockResolvedValueOnce({ checkIns: [] })
      .mockResolvedValueOnce({ donations: [gift('a')] })
      .mockResolvedValueOnce({ checkIns: [] })
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap())
    open('donations')
    await settled()
    open('events/e')
    await state().load()
    expect(state().history).toEqual({ donations: 'ready', 'events/e': { error: 'Actualisation incomplète. Réessayez.' } })
    expect(state().donations).toEqual([gift('a')])
    expect(state().checkIns).toEqual([arrival('supprimée')])
    expect(state().error).toBe('Dons indisponibles.')
    await state().readHistory('events/e')
    expect(state().history['events/e']).toBe('ready')
    expect(state().checkIns).toEqual([])
  })

  it('deux historiques en attente : chacun indique sa propre erreur sans notification', async () => {
    const pending = later<Partial<HistoryData>>()
    vi.spyOn(api, 'history')
      .mockReturnValueOnce(pending.promise)
      .mockReturnValueOnce(pending.promise)
      .mockRejectedValueOnce(new Error('Dons indisponibles.'))
      .mockRejectedValueOnce(new Error('Présences indisponibles.'))
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap())
    open('donations')
    open('events/e')
    await state().load()
    expect(state().history).toEqual({ donations: { error: 'Dons indisponibles.' }, 'events/e': { error: 'Présences indisponibles.' } })
    expect(state().error).toBeNull()
  })

  it('si la page ferme pendant le rechargement, son historique en échec ne bloque pas la suite', async () => {
    let reject!: (err: Error) => void
    const failing = new Promise<Partial<HistoryData>>((_, r) => (reject = r))
    const pending = later<Partial<HistoryData>>()
    vi.spyOn(api, 'history').mockReturnValueOnce(pending.promise).mockReturnValueOnce(failing)
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap({ donations: [gift('à moi')] }))
    open('donations')
    const loading = state().load()
    await settled()
    close.pop()!()
    reject(new Error('Dons indisponibles.'))
    await loading
    expect(state().history).toEqual({})
    expect(state().donations).toEqual([gift('à moi')])
    expect(state().error).toBeNull()
  })
})

describe('nombre de messages d’un groupe', () => {
  it('avance d’un par message envoyé, même le premier, et pas deux fois pour un renvoi', async () => {
    const message: GroupMessage = { id: 'm', groupId: 'g', personId: 'p', text: 'Bonjour', sentAt: '2026-01-04T10:00:00.000Z' }
    vi.spyOn(api.groups, 'send').mockResolvedValue(message)
    await state().sendGroupMessage('g', 'Bonjour', 'm')
    await state().sendGroupMessage('g', 'Bonjour', 'm')
    expect(state().messageCounts).toEqual([{ groupId: 'g', messages: 1 }])
  })
})
