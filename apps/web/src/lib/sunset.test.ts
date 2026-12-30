import { describe, expect, it } from 'vitest'
import { wallClock } from './churchTime'
import { keepsSabbath, sabbathAround } from './sabbath'
import { CITIES, knownCity, sunset, sunsetCityOf } from './sunset'

const PARIS = 'Europe/Paris'
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

describe('coucher du soleil', () => {
  it.each([
    // Greenwich, solstices and equinoxes: times found in any almanac.
    ['2024-06-20', [51.48, 0], 'Europe/London', '21:21'],
    ['2024-12-21', [51.48, 0], 'Europe/London', '15:53'],
    ['2024-06-21', CITIES.Paris, PARIS, '21:58'],
    ['2024-12-21', CITIES.Paris, PARIS, '16:56'],
    // Equator, equinox: twelve hours of day, and a few minutes.
    ['2024-03-20', [0, 0], 'UTC', '18:11'],
  ] as const)('le %s', (day, place, timeZone, expected) => {
    const shown = wallClock(sunset(day, place)!, timeZone)
    expect(shown.date).toBe(day)
    expect(Math.abs(minutes(shown.time) - minutes(expected)), shown.time).toBeLessThanOrEqual(2)
  })

  it('garde le bon jour loin de Greenwich, et ne dit rien quand le soleil ne se couche pas', () => {
    expect(wallClock(sunset('2027-01-09', [-17.55, -149.56])!, 'Pacific/Tahiti').date).toBe('2027-01-09')
    expect(wallClock(sunset('2027-01-09', CITIES['Saint-Denis de La Réunion'])!, 'Indian/Reunion').date).toBe('2027-01-09')
    expect(sunset('2026-06-21', [69.65, 18.96])).toBeUndefined()
    expect(sunset('2026-12-21', [69.65, 18.96])).toBeUndefined()
  })

  it('reconnaît une ville sans deviner', () => {
    for (const text of ['lyon', ' Lyon 3', 'LYON']) expect(knownCity(text)).toBe('Lyon')
    expect(knownCity('Saint Etienne')).toBe('Saint-Étienne')
    for (const text of ['', 'Villeurbanne', 'Lyon Est', 'Parisot']) expect(knownCity(text)).toBeUndefined()
    expect(sunsetCityOf({ city: 'Villeurbanne', sunsetCity: 'Lyon' })).toBe('Lyon')
    expect(sunsetCityOf({ city: 'Lyon', sunsetCity: '' })).toBe('Lyon')
  })
})

describe('heures du sabbat', () => {
  const days = (now: string) => {
    const { start, end } = sabbathAround(CITIES.Lyon, PARIS, new Date(now))!
    return [wallClock(start, PARIS).date, wallClock(end, PARIS).date]
  }

  it('montre le sabbat en cours jusqu’à sa fin, puis le suivant', () => {
    // Saturday 9 January 2027: sunset in Lyon a little after 17:10.
    expect(days('2027-01-06T12:00:00Z')).toEqual(['2027-01-08', '2027-01-09'])
    expect(days('2027-01-08T20:00:00Z')).toEqual(['2027-01-08', '2027-01-09'])
    expect(days('2027-01-09T15:00:00Z')).toEqual(['2027-01-08', '2027-01-09'])
    expect(days('2027-01-09T17:00:00Z')).toEqual(['2027-01-15', '2027-01-16'])
  })

  it('seulement quand la célébration principale est le samedi', () => {
    const type = (category: 'culte' | 'priere', defaultWeekday?: number) => ({ category, defaultWeekday }) as never
    expect(keepsSabbath([type('priere', 5), type('culte', 6)])).toBe(true)
    expect(keepsSabbath([type('culte', 0), type('culte', 6)])).toBe(false)
    expect(keepsSabbath([type('culte')])).toBe(false)
    expect(keepsSabbath([])).toBe(false)
  })
})
