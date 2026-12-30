import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { followChanges } from './realtime'

function setup(outcome = 'refreshed') {
  const handlers: Record<string, (reason?: string) => void> = {}
  const socket = { id: 's1', active: false, connect: vi.fn(), disconnect: vi.fn(), on: vi.fn((event: string, handler: () => void) => void (handlers[event] = handler)) }
  const reload = vi.fn(async () => true)
  const refresh = vi.fn(async () => outcome)
  const stop = followChanges(socket as unknown as Parameters<typeof followChanges>[0], { reload, refresh })
  return { socket, reload, refresh, stop, emit: (event: string, reason?: string) => handlers[event](reason) }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(Math, 'random').mockReturnValue(0.5)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('followChanges', () => {
  it('recharge une fois pour plusieurs changements, et pas à la première connexion', async () => {
    const t = setup()
    t.emit('connect')
    await vi.advanceTimersByTimeAsync(1_000)
    expect(t.reload).not.toHaveBeenCalled()
    t.emit('invalidate')
    t.emit('invalidate')
    await vi.advanceTimersByTimeAsync(1_000)
    expect(t.reload).toHaveBeenCalledTimes(1)
  })

  it('une suite de changements ne repousse pas le rechargement et n’en demande pas un chacun', async () => {
    const t = setup()
    for (let i = 0; i < 50; i++) {
      t.emit('invalidate')
      await vi.advanceTimersByTimeAsync(200)
    }
    // 10 s of changes: a reload after 0.8 s, then one every 3.5 s.
    expect(t.reload).toHaveBeenCalledTimes(3)
    // The last change is never left out.
    await vi.advanceTimersByTimeAsync(4_000)
    expect(t.reload).toHaveBeenCalledTimes(4)
  })

  it('attend la fin du chargement en cours, puis en refait un seul pour ce qui a changé entre-temps', async () => {
    const t = setup()
    let answer = (_done: boolean) => {}
    t.reload.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
    for (let i = 0; i < 50; i++) {
      t.emit('invalidate')
      await vi.advanceTimersByTimeAsync(200)
    }
    expect(t.reload).toHaveBeenCalledTimes(1)
    answer(true)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(t.reload).toHaveBeenCalledTimes(2)
    // Nothing has changed since: no third one.
    await vi.advanceTimersByTimeAsync(60_000)
    expect(t.reload).toHaveBeenCalledTimes(2)
  })

  it('recommence de plus en plus rarement quand le serveur est trop occupé : le changement n’est pas perdu', async () => {
    const t = setup()
    t.reload.mockResolvedValueOnce(false).mockResolvedValueOnce(false)
    t.emit('invalidate')
    // At 0.8, 2.8 and 6.8 s.
    await vi.advanceTimersByTimeAsync(6_000)
    expect(t.reload).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(t.reload).toHaveBeenCalledTimes(3)
  })

  it('arrêté pendant un chargement, ne recharge plus', async () => {
    const t = setup()
    let answer = (_done: boolean) => {}
    t.reload.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
    t.emit('invalidate')
    await vi.advanceTimersByTimeAsync(1_000)
    t.emit('invalidate')
    t.stop()
    answer(true)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(t.reload).toHaveBeenCalledTimes(1)
  })

  it('n’appelle pas l’API au même instant que les autres écrans', async () => {
    vi.mocked(Math.random).mockReturnValueOnce(0).mockReturnValueOnce(0.9)
    const [first, last] = [setup(), setup()]
    first.emit('invalidate')
    last.emit('invalidate')
    await vi.advanceTimersByTimeAsync(400)
    expect(first.reload).toHaveBeenCalledTimes(1)
    expect(last.reload).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(900)
    expect(last.reload).toHaveBeenCalledTimes(1)
  })

  it('recharge à la reprise, pour ce qui a été manqué', async () => {
    const t = setup()
    t.emit('connect')
    t.emit('disconnect')
    t.emit('connect')
    await vi.advanceTimersByTimeAsync(1_000)
    expect(t.reload).toHaveBeenCalledTimes(1)
  })

  it('se reconnecte avec la session actuelle quand l’API a coupé l’ancienne, pas après un arrêt voulu', async () => {
    const t = setup()
    t.emit('connect')
    t.emit('disconnect', 'transport close')
    expect(t.socket.connect).not.toHaveBeenCalled()
    t.emit('disconnect', 'io server disconnect')
    expect(t.socket.connect).toHaveBeenCalledTimes(1)
    t.stop()
    t.emit('disconnect', 'io server disconnect')
    expect(t.socket.connect).toHaveBeenCalledTimes(1)
  })

  it('renouvelle un jeton refusé, puis se reconnecte et recharge', async () => {
    const t = setup()
    t.emit('connect_error')
    await vi.advanceTimersByTimeAsync(0)
    expect(t.refresh).toHaveBeenCalledTimes(1)
    expect(t.socket.connect).toHaveBeenCalledTimes(1)
    t.emit('connect')
    await vi.advanceTimersByTimeAsync(1_000)
    expect(t.reload).toHaveBeenCalledTimes(1)
  })

  it('espace les essais si le refus persiste', async () => {
    const t = setup()
    t.socket.connect.mockImplementation(() => t.emit('connect_error'))
    t.emit('connect_error')
    await vi.advanceTimersByTimeAsync(60_000)
    // At 0, 2, 6, 14 and 30 s; the next one would be at 62 s.
    expect(t.refresh).toHaveBeenCalledTimes(5)
    t.stop()
    await vi.advanceTimersByTimeAsync(600_000)
    expect(t.refresh).toHaveBeenCalledTimes(5)
  })

  it('laisse socket.io gérer une coupure du réseau', async () => {
    const t = setup()
    t.socket.active = true
    t.emit('connect_error')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(t.refresh).not.toHaveBeenCalled()
  })

  it.each(['ended', 'interrupted'])('ne se reconnecte pas si le renouvellement donne « %s »', async (outcome) => {
    const t = setup(outcome)
    t.emit('connect_error')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(t.socket.connect).not.toHaveBeenCalled()
  })
})
