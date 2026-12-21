import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { retryDelay, startRetrying } from './reconnect'

describe('retryDelay', () => {
  it('double à chaque essai, sans dépasser une minute', () => {
    expect([0, 1, 2, 3, 4, 5, 50].map((n) => retryDelay(n, 0.5))).toEqual([2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 60_000])
  })

  it('s’étale de 25 % autour de ce délai', () => {
    expect(retryDelay(0, 0)).toBe(1_500)
    expect(retryDelay(0, 1)).toBe(2_500)
  })
})

describe('startRetrying', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('espace les essais, puis s’arrête', async () => {
    const attempt = vi.fn(async () => {})
    const retry = startRetrying(attempt)
    expect(attempt).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(60_000)
    // After 2, 6, 14 and 30 s; the next one would be at 62 s.
    expect(attempt).toHaveBeenCalledTimes(4)
    retry.stop()
    await vi.advanceTimersByTimeAsync(600_000)
    expect(attempt).toHaveBeenCalledTimes(4)
  })

  it('n’empile pas les essais quand le serveur tarde à répondre', async () => {
    let answer = () => {}
    const attempt = vi.fn(() => new Promise<void>((resolve) => (answer = resolve)))
    const retry = startRetrying(attempt)
    void retry.now()
    void retry.now()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(attempt).toHaveBeenCalledTimes(1)
    answer()
    await vi.advanceTimersByTimeAsync(4_000)
    expect(attempt).toHaveBeenCalledTimes(2)
    retry.stop()
  })
})
