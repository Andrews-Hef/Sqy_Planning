import { afterEach, describe, expect, it, vi } from 'vitest'
import { addDays, addMonths, dayFormatter, editedInstant, mondayOf, nextWeekday, todayIn, wallClock, zonedInstant } from './churchTime'

const PARIS = 'Europe/Paris'

afterEach(() => vi.unstubAllEnvs())

// Same cases as `zonedInstant` in the API (group-meetings.spec.ts), from devices all over the world.
describe.each(['Europe/Paris', 'America/Martinique', 'Pacific/Auckland', 'Pacific/Kiritimati'])('appareil réglé sur %s', (device) => {
  const onDevice = (fn: () => void) => () => {
    vi.stubEnv('TZ', device)
    expect(new Date(2027, 0, 5, 12).getTimezoneOffset()).toBe({ 'Europe/Paris': -60, 'America/Martinique': 240, 'Pacific/Auckland': -780, 'Pacific/Kiritimati': -840 }[device])
    fn()
  }

  it('10:00 est 10:00 à l’église, été comme hiver', onDevice(() => {
    expect(zonedInstant('2027-01-05', '10:00', PARIS)).toBe('2027-01-05T09:00:00.000Z')
    expect(zonedInstant('2027-07-06', '10:00', PARIS)).toBe('2027-07-06T08:00:00.000Z')
    expect(wallClock('2027-01-05T09:00:00.000Z', PARIS)).toEqual({ date: '2027-01-05', time: '10:00' })
  }))

  it('suit les changements d’heure de l’église', onDevice(() => {
    // 28 March: 02:30 does not exist. 31 October: 02:30 happens twice, the first one counts.
    expect(wallClock(zonedInstant('2027-03-28', '02:30', PARIS)!, PARIS)).toEqual({ date: '2027-03-28', time: '03:30' })
    expect(zonedInstant('2027-03-28', '01:59', PARIS)).toBe('2027-03-28T00:59:00.000Z')
    expect(zonedInstant('2027-03-28', '10:00', PARIS)).toBe('2027-03-28T08:00:00.000Z')
    expect(zonedInstant('2027-10-31', '02:30', PARIS)).toBe('2027-10-31T00:30:00.000Z')
    expect(zonedInstant('2027-10-31', '10:00', PARIS)).toBe('2027-10-31T09:00:00.000Z')
  }))

  it('relit ce qui a été saisi, même autour de minuit et du nouvel an', onDevice(() => {
    for (const zone of [PARIS, 'America/Martinique', 'Pacific/Auckland'])
      for (const [date, time] of [['2027-01-01', '00:00'], ['2027-07-14', '00:15'], ['2027-12-31', '23:59']])
        expect(wallClock(zonedInstant(date, time, zone)!, zone)).toEqual({ date, time })
  }))

  it('compte en jours, sans les décaler', onDevice(() => {
    expect(addDays('2027-03-27', 2)).toBe('2027-03-29')
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31')
    expect([mondayOf('2026-12-21'), mondayOf('2026-12-27')]).toEqual(['2026-12-21', '2026-12-21'])
    expect([addMonths('2027-01-31', 1), addMonths('2027-01-31', -1), addMonths('2027-01-31', 0)]).toEqual(['2027-02-01', '2026-12-01', '2027-01-01'])
  }))

  it('dit le jour de l’église', onDevice(() => {
    expect(dayFormatter(PARIS)('2026-12-23T23:30:00Z')).toBe('2026-12-24')
    expect(todayIn(PARIS, new Date('2026-12-23T22:30:00Z'))).toBe('2026-12-23')
  }))
})

describe('saisie incomplète', () => {
  it('ne donne pas d’heure, sans erreur', () => {
    for (const [date, time] of [['', '10:00'], ['2027-01-05', ''], ['2027-1', '10:00'], ['12027-01-05', '10:00'], ['2027-13-40', '10:00']])
      expect(zonedInstant(date, time, PARIS), `${date} ${time}`).toBeUndefined()
  })

  it('accepte une année en cours de frappe', () => {
    expect(zonedInstant('0002-01-05', '10:00', PARIS)).toMatch(/^0002-01-05T/)
  })
})

describe('editedInstant', () => {
  it('garde l’heure d’origine quand rien n’a changé, même la deuxième fois qu’il est 02:30', () => {
    const second = '2027-10-31T01:30:00.000Z'
    expect(editedInstant('2027-10-31', '02:30', PARIS, second)).toBe(second)
    expect(editedInstant('2027-10-31', '02:45', PARIS, second)).toBe('2027-10-31T00:45:00.000Z')
    expect(editedInstant('2027-10-31', '02:30', PARIS)).toBe('2027-10-31T00:30:00.000Z')
  })
})

it('nextWeekday : le prochain samedi ou dimanche, jamais le jour même', () => {
  // 2026-12-26 est un samedi.
  expect(nextWeekday('2026-12-25', 6)).toBe('2026-12-26')
  expect(nextWeekday('2026-12-26', 6)).toBe('2027-01-02')
  expect(nextWeekday('2026-12-26', 0)).toBe('2026-12-27')
  expect(nextWeekday('2026-12-27', 0)).toBe('2027-01-03')
})
