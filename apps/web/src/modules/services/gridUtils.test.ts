import type { Assignment, Plan, Team } from '@rassemble/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildGrid, plansWithin, vacancies } from './gridUtils'

const team = (id: string, positions: string[], serviceTypeIds = ['culte']): Team => ({ id, name: id, tag: '', positions, serviceTypeIds })
const plan = (id: string, date: string, assignments: Partial<Assignment>[] = [], serviceTypeId = 'culte'): Plan => ({
  id,
  serviceTypeId,
  title: id,
  date,
  moment: 'morning',
  items: [],
  assignments: assignments.map((a, i) => ({ id: `${id}-${i}`, personId: `p${i}`, teamId: 'louange', position: 'Chant', status: 'confirmed', ...a })),
})

describe('plansWithin', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime('2026-12-21T11:00:00Z')
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  /** In December and January, the church is one hour ahead of UTC. */
  const at = (day: number, hour = 10) => new Date(Date.UTC(2026, 11, day, hour - 1)).toISOString()

  it.each(['Europe/Paris', 'America/Martinique', 'Pacific/Auckland'])('garde les célébrations à venir jusqu’à la fin du dernier jour à l’église, dans l’ordre : %s', (device) => {
    vi.stubEnv('TZ', device)
    const plans = [plan('dernier jour', at(21 + 28, 23)), plan('trop loin', at(21 + 29, 0)), plan('demain', at(22)), plan('hier', at(20))]
    expect(plansWithin(plans, 4, 'Europe/Paris').map((p) => p.id)).toEqual(['demain', 'dernier jour'])
    expect(plansWithin(plans, 8, 'Europe/Paris').map((p) => p.id)).toEqual(['demain', 'dernier jour', 'trop loin'])
  })

  it('filtre par type de célébration', () => {
    const plans = [plan('a', at(22)), plan('b', at(23), [], 'jeunes')]
    expect(plansWithin(plans, 4, 'Europe/Paris', 'jeunes').map((p) => p.id)).toEqual(['b'])
  })
})

describe('buildGrid', () => {
  const louange = team('louange', ['Chant', 'Piano'])

  it('met une ligne par poste et une case par célébration', () => {
    const [group] = buildGrid([plan('a', '2026-12-27T09:00:00Z', [{}]), plan('b', '2027-01-03T09:00:00Z')], [louange])
    expect(group.rows.map((r) => [r.position, r.cells.map((c) => c.vacant)])).toEqual([
      ['Chant', [false, true]],
      ['Piano', [true, true]],
    ])
  })

  it('compte comme à pourvoir un poste où tout le monde a refusé, mais garde le refus visible', () => {
    const p = plan('a', '2026-12-27T09:00:00Z', [{ status: 'declined' }, { position: 'Piano', status: 'pending' }])
    const grid = buildGrid([p], [louange])
    expect(grid[0].rows[0].cells[0]).toMatchObject({ vacant: true, assignments: [{ status: 'declined' }] })
    expect(grid[0].rows[1].cells[0].vacant).toBe(false)
    expect(vacancies(grid).get('a')).toBe(1)
  })

  it('n’attend personne d’une équipe qui ne sert pas sur ce type, et cache une équipe sans célébration', () => {
    const accueil = team('accueil', ['Porte'], ['jeunes'])
    const plans = [plan('a', '2026-12-27T09:00:00Z'), plan('b', '2027-01-03T09:00:00Z', [], 'jeunes')]
    const grid = buildGrid(plans, [louange, accueil, team('sono', ['Son'], ['autre'])])
    expect(grid.map((g) => g.team.id)).toEqual(['louange', 'accueil'])
    expect(grid[1].rows[0].cells.map((c) => [c.applicable, c.vacant])).toEqual([
      [false, false],
      [true, true],
    ])
  })

  it('indique les places libres d’un poste ouvert, sur sa seule célébration', () => {
    const plans = [plan('a', '2026-12-27T09:00:00Z', [{}, { status: 'declined' }]), plan('b', '2027-01-03T09:00:00Z')]
    const open = { id: 'o', planId: 'a', teamId: 'louange', position: 'Chant', seats: 3 }
    const [chant, piano] = buildGrid(plans, [louange], [open])[0].rows
    expect(chant.cells.map((c) => c.openSeats)).toEqual([2, undefined])
    expect(piano.cells.map((c) => c.openSeats)).toEqual([undefined, undefined])
  })

  it('montre un poste retiré seulement là où quelqu’un y est encore prévu', () => {
    const plans = [plan('a', '2026-12-27T09:00:00Z', [{ position: 'Flûte' }]), plan('b', '2027-01-03T09:00:00Z')]
    const row = buildGrid(plans, [louange])[0].rows[2]
    expect(row).toMatchObject({ position: 'Flûte', removed: true })
    expect(row.cells.map((c) => [c.applicable, c.vacant])).toEqual([
      [true, false],
      [false, false],
    ])
  })
})
