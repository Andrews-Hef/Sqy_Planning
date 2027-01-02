import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { byLastName, dateParts, formatDateTime, formatDateYear, formatDayMonth, formatLongDate, formatMonth, formatPeriod, formatRelative, formatShortDate, formatTime, formatTimes, formatWeekday, setDisplayZone } from './format'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('dates en toutes lettres', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-20T12:00:00Z'))
  })

  it('donnent l’année au-delà de six mois, avant comme après', () => {
    expect(formatLongDate('2026-12-24')).toBe('Jeudi 24 décembre')
    expect(formatLongDate('2025-12-24T09:00:00Z')).toBe('Mercredi 24 décembre 2025')
    expect(formatPeriod('2027-01-05', '2027-01-14')).toBe('du 5 au 14 janvier')
    expect(formatPeriod('2027-01-28', '2027-02-01')).toBe('du 28 janvier au 1er février')
    expect(formatShortDate('2026-01-08')).toBe('8 janv. 2026')
    expect(formatShortDate('2027-07-01')).toBe('1er juil.')
    expect(formatShortDate('2027-09-01')).toBe('1er sept. 2027')
    expect(formatRelative('2025-12-24T09:00:00Z')).toBe('24 déc. 2025')
  })

  it('se découpent pour une tuile, au jour de l’église', () => {
    expect(dateParts('2027-01-31T23:30:00Z')).toEqual({ weekday: 'lun.', day: '1', month: 'févr.' })
    expect(dateParts('2027-01-31')).toEqual({ weekday: 'dim.', day: '31', month: 'janv.' })
  })

  it.each(['America/Martinique', 'Europe/Paris', 'Pacific/Auckland', 'Pacific/Kiritimati'])('sont celles de l’église sur un appareil réglé sur %s', (device) => {
    vi.stubEnv('TZ', device)
    // A day without a time stays the same.
    expect(formatLongDate('2026-12-23')).toBe('Mercredi 23 décembre')
    expect(formatDateYear('2026-12-23')).toBe('23 décembre 2026')
    expect(formatShortDate('2026-12-23')).toBe('23 déc.')
    expect(formatWeekday('2026-12-23')).toBe('mer. 23')
    expect(formatMonth('2027-01')).toBe('janvier 2027')
    // 00:15 at the church, still the day before in Martinique.
    expect(`${formatLongDate('2027-07-13T22:15:00Z')} ${formatTime('2027-07-13T22:15:00Z')}`).toBe('Mercredi 14 juillet 00:15')
    expect(formatDateTime('2026-12-01T10:00:00Z')).toBe('01/12/2026 11:00:00')
  })

  it('suivent le fuseau donné par l’API', () => {
    setDisplayZone('America/Martinique')
    expect(`${formatLongDate('2027-01-05T01:00:00Z')} ${formatTime('2027-01-05T01:00:00Z')}`).toBe('Lundi 4 janvier 21:00')
    setDisplayZone('Europe/Paris')
  })

  it('écrit « 1er » le premier jour du mois seulement', () => {
    expect(formatLongDate('2027-01-01')).toBe('Vendredi 1er janvier')
    expect(formatDateYear('2027-01-01')).toBe('1er janvier 2027')
    expect(formatDayMonth('2027-01-01')).toBe('1er janvier')
    expect(formatShortDate('2027-01-01')).toBe('1er janv.')
    expect(['2027-01-02', '2027-01-11', '2027-01-21', '2027-01-31'].map(formatDayMonth)).toEqual(['2 janvier', '11 janvier', '21 janvier', '31 janvier'])
  })

  it('l’écrit aussi pour une date ancienne', () => {
    expect(formatRelative('2027-01-01T12:00:00Z')).toBe('1er janv.')
    expect(formatRelative('2027-01-19T12:00:00Z')).toBe('hier')
  })
})

describe('formatTimes', () => {
  it('dit quand la fin est le lendemain, à la date de l’église', () => {
    setDisplayZone('Europe/Paris')
    expect(formatTimes('2027-01-05T18:00:00Z', 120)).toBe('19:00 – 21:00')
    expect(formatTimes('2027-01-05T18:00:00Z', 1440)).toBe('19:00 – 19:00 (le lendemain)')
    expect(formatTimes('2027-01-05T22:30:00Z', 60)).toBe('23:30 – 00:30 (le lendemain)')
  })
})

describe('byLastName', () => {
  it('range par nom puis par prénom, sans tenir compte des accents', () => {
    const people = ['Zoé Etienne', 'Marc Ézan', 'Ana Étienne', 'Luc Dubois'].map((full) => ({ firstName: full.split(' ')[0], lastName: full.split(' ')[1] }))
    expect(people.sort(byLastName).map((p) => p.firstName)).toEqual(['Luc', 'Zoé', 'Ana', 'Marc'])
  })
})
