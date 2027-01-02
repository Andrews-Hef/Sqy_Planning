import type { CommunityStats } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { ageRows, attendanceColumns, lastTwelveMonths, participationRows, peopleColumns, statsCsv, statusRows } from './statsUtils'

const stats: CommunityStats = {
  from: '2025-12-01',
  to: '2026-01-20',
  total: 10,
  statuses: [
    { id: 'membre', name: 'Membre', count: 5 },
    { id: 'participant', name: 'Participant régulier', count: 2 },
    { id: 'visiteur', name: 'Visiteur', count: 1 },
    { id: 'inactif', name: 'Inactif', count: 2 },
  ],
  active: {
    total: 8,
    ages: [
      { min: 0, max: 11, count: 2 },
      { min: 12, count: 4 },
    ],
    withoutBirthdate: 2,
    inGroup: 4,
    inTeam: 2,
    inHousehold: 0,
  },
  months: [
    { month: '2025-12', arrivals: 1, people: 9, headcounts: 0, attendance: null, averageAttendance: null },
    { month: '2026-01', arrivals: 1, people: 10, headcounts: 2, attendance: 181, averageAttendance: 91 },
  ],
}

describe('lastTwelveMonths', () => {
  it('commence au premier jour du onzième mois précédent, au fuseau de l’application', () => {
    expect(lastTwelveMonths('Europe/Paris', new Date('2026-12-22T12:00:00Z'))).toEqual({ from: '2026-01-01', to: '2026-12-22' })
    const newYearInParis = new Date('2026-12-31T23:30:00Z')
    expect(lastTwelveMonths('Europe/Paris', newYearInParis)).toEqual({ from: '2026-02-01', to: '2027-01-01' })
    expect(lastTwelveMonths('America/Cayenne', newYearInParis)).toEqual({ from: '2026-01-01', to: '2026-12-31' })
  })
})

describe('répartitions', () => {
  it('rapporte les statuts à toutes les fiches, le reste aux fiches actives', () => {
    expect(statusRows(stats).map((r) => [r.label, r.value, r.share])).toEqual([
      ['Membre', 5, 0.5],
      ['Participant régulier', 2, 0.2],
      ['Visiteur', 1, 0.1],
      ['Inactif', 2, 0.2],
    ])
    expect(participationRows(stats).map((r) => r.share)).toEqual([0.5, 0.25, 0])
  })

  it('termine les âges par les dates inconnues, et les parts font le tout', () => {
    const rows = ageRows(stats)
    expect(rows.map((r) => r.label)).toEqual(['0 à 11 ans', '12 ans et plus', 'Sans date de naissance'])
    expect(rows.reduce((sum, r) => sum + r.share, 0)).toBe(1)
  })

  it('ne divise pas par zéro sans fiche active', () => {
    expect(participationRows({ ...stats, active: { ...stats.active, total: 0, inGroup: 0, inTeam: 0 } }).map((r) => r.share)).toEqual([0, 0, 0])
  })
})

describe('mois', () => {
  it('montre le cumul des fiches et les arrivées', () => {
    expect(peopleColumns(stats)[1]).toMatchObject({ label: '01/26', title: 'janvier 2026', value: 10, details: [{ value: '10' }, { value: '1' }] })
  })

  it('un mois sans comptage n’a pas de valeur, et le dit', () => {
    const [december, january] = attendanceColumns(stats)
    expect(december.value).toBeNull()
    expect(december.details.map((d) => d.value)).toEqual(['non compté', '0', 'non compté'])
    expect(january.details.map((d) => d.value)).toEqual(['181', '2', '91'])
  })
})

describe('statsCsv', () => {
  it('écrit un chiffre par ligne, et laisse vide un mois sans comptage', () => {
    const lines = statsCsv(stats).trim().split('\r\n')
    expect(lines[0]).toBe('"Rubrique";"Période";"Mesure";"Valeur"')
    expect(lines).toContain('"Âge (fiches actives)";"Aujourd’hui";"Sans date de naissance";"2"')
    expect(lines).toContain('"Comptages";"décembre 2025";"Nombre de comptages";"0"')
    expect(lines).toContain('"Comptages";"décembre 2025";"Présences comptées";""')
    expect(lines).toContain('"Comptages";"janvier 2026";"Présences comptées";"181"')
    expect(lines).toHaveLength(1 + 2 + 4 + 3 + 3 + 5 * 2)
  })
})
