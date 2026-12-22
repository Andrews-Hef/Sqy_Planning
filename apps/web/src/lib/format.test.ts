import { afterEach, describe, expect, it, vi } from 'vitest'
import { dayIso, localDay, localTime, localToday } from './format'

afterEach(() => vi.useRealTimers())

describe('jours et heures de l’appareil', () => {
  it('donne le jour et l’heure locaux, avec des zéros', () => {
    const d = new Date(2027, 0, 4, 9, 5)
    expect(localDay(d)).toBe('2027-01-04')
    expect(localDay(d.toISOString())).toBe('2027-01-04')
    expect(localTime(d)).toBe('09:05')
  })

  it('donne le jour local même juste avant et juste après minuit', () => {
    vi.useFakeTimers()
    // At one of these two, the UTC day differs from the local one, unless the device is itself in UTC.
    for (const [h, m] of [[0, 5], [23, 55]]) {
      vi.setSystemTime(new Date(2027, 5, 15, h, m))
      expect(localToday()).toBe('2027-06-15')
    }
  })

  it('lit un jour à midi, sans décalage', () => {
    expect(localDay(dayIso('2027-03-28'))).toBe('2027-03-28')
  })
})
