import type { BootstrapData } from '@rassemble/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api'
import { shouldRetry } from '../lib/reconnect'
import { EMPTY } from './state'
import { useAppStore } from './useAppStore'
import { useConnectionStore } from './useConnectionStore'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const busy = () => json(503, { message: 'Le serveur est très occupé.' })
const data = (more: Partial<BootstrapData> = {}) => ({ ...EMPTY, timeZone: 'Europe/Paris', currentUserId: 'moi', ...more })
const state = useAppStore.getState
const retrying = () => shouldRetry(useConnectionStore.getState(), state().status)

const settled = () => new Promise((resolve) => setTimeout(resolve))

beforeEach(() => {
  state().clear()
  useConnectionStore.setState({ interrupted: false, busy: false })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('serveur trop occupé (503)', () => {
  it('au premier chargement : nouvel essai automatique, sans faire clignoter l’écran, jusqu’à la réponse', async () => {
    const fetchMock = vi.fn(async () => busy())
    vi.stubGlobal('fetch', fetchMock)
    await state().load()
    expect(state()).toMatchObject({ status: 'error', error: 'Le serveur est très occupé.' })
    expect(retrying()).toBe(true)

    fetchMock.mockResolvedValueOnce(json(200, data()))
    const again = state().load()
    expect(state().status).toBe('error')
    await again
    expect(state()).toMatchObject({ status: 'ready', error: null })
    expect(retrying()).toBe(false)
  })

  it('un autre refus attend un clic, comme avant', async () => {
    vi.stubGlobal('fetch', async () => json(500, { message: 'Erreur interne' }))
    await state().load()
    expect(state().status).toBe('error')
    expect(retrying()).toBe(false)
  })

  it('données déjà à l’écran : elles restent, le temps réel recommence, et le message ne s’affiche qu’une fois', async () => {
    useAppStore.setState({ status: 'ready' })
    vi.stubGlobal('fetch', async () => busy())
    await state().load()
    expect(state()).toMatchObject({ status: 'ready', error: 'Le serveur est très occupé.' })
    expect(useConnectionStore.getState().busy).toBe(true)
    expect(retrying()).toBe(false)
    state().dismissError()
    await state().load()
    expect(state().error).toBeNull()
  })

  it('un historique refusé pour cette raison compte aussi', async () => {
    useAppStore.setState({ status: 'ready' })
    vi.stubGlobal('fetch', async (url: string) => (url === '/api/bootstrap' ? json(200, data()) : busy()))
    const close = state().openHistory('plans')
    await state().load()
    expect(useConnectionStore.getState().busy).toBe(true)
    close()
  })
})

describe('lecture sans réponse', () => {
  /** The time limit of the requests, reached when the test says so. */
  function limit() {
    const controller = new AbortController()
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal)
    return controller
  }
  const aborted = (signal?: AbortSignal | null) => new Promise<never>((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason)))

  it.each<[string, (init: RequestInit) => Promise<Response>]>([
    ['jamais répondue', ({ signal }) => aborted(signal)],
    ['interrompue au milieu de la réponse', async ({ signal }) => Object.assign(json(200, {}), { json: () => aborted(signal) })],
  ])('%s : abandonnée comme une coupure, donc recommencée', async (_, answer) => {
    const time = limit()
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) => answer(init))
    useAppStore.setState({ status: 'ready' })
    const reading = state().load()
    await settled()
    time.abort()
    await reading
    expect(state()).toMatchObject({ status: 'ready', error: null })
    expect(retrying()).toBe(true)
  })

  it('une écriture n’est jamais abandonnée', async () => {
    const time = limit()
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => json(201, { id: 'x' }))
    vi.stubGlobal('fetch', fetchMock)
    await api.tasks.remove('x')
    expect(fetchMock.mock.calls[0][1].signal).not.toBe(time.signal)
  })
})
