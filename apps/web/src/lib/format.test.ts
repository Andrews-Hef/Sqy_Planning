import { afterEach, describe, expect, it, vi } from 'vitest'
import { dayIso, formatDateYear, formatDayMonth, formatLongDate, formatRelative, formatShortDate, localDay, localTime, localToday } from './format'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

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

describe('dates en toutes lettres', () => {
  it.each(['America/Martinique', 'Europe/Paris', 'Pacific/Auckland'])('un jour sans heure reste le même : %s', async (zone) => {
    vi.stubEnv('TZ', zone)
    // The formats take the zone of the device when the file is loaded.
    vi.resetModules()
    const { formatDateYear, formatLongDate, formatShortDate } = await import('./format')
    expect(formatLongDate('2026-12-23')).toBe('Mercredi 23 décembre')
    expect(formatDateYear('2026-12-23')).toBe('23 décembre 2026')
    expect(formatShortDate('2026-12-23')).toBe('23 déc.')
  })

  it('écrit « 1er » le premier jour du mois seulement', () => {
    expect(formatLongDate('2027-01-01')).toBe('Vendredi 1er janvier')
    expect(formatDateYear('2027-01-01')).toBe('1er janvier 2027')
    expect(formatDayMonth('2027-01-01')).toBe('1er janvier')
    expect(formatShortDate('2027-01-01')).toBe('1er janv.')
    expect(['2027-01-02', '2027-01-11', '2027-01-21', '2027-01-31'].map(formatDayMonth)).toEqual(['2 janvier', '11 janvier', '21 janvier', '31 janvier'])
  })

  it('l’écrit aussi pour une date ancienne', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2027, 0, 20, 12))
    expect(formatRelative(new Date(2027, 0, 1, 12).toISOString())).toBe('1er janv.')
    expect(formatRelative(new Date(2027, 0, 19, 12).toISOString())).toBe('hier')
  })
})
