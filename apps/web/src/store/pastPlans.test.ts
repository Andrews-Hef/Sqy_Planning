/** An admin's store only holds the recent plans: with what each page reads, every figure is the one all the plans give. */
import type { BootstrapData, CheckIn, Headcount, HistoryData, Plan, ServiceType, Song, Team } from '@rassemble/shared'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api'
import { addDays, dayFormatter, zonedInstant } from '../lib/churchTime'
import { isUpcoming } from '../lib/format'
import { calendarEntries, entriesByDay, monthGrid } from '../modules/calendar/calendarUtils'
import { countableEntries, headcountRows } from '../modules/calendar/headcountUtils'
import { participation } from '../modules/people/participation'
import { buildGrid, plansWithin } from '../modules/services/gridUtils'
import { conflictFor, isBeforePlans, staffing } from '../modules/services/planUtils'
import { servicesThatMonth } from '../modules/services/proposalUtils'
import { buildSongReport, songReportCsv } from '../modules/services/songReport'
import { songUsage } from '../modules/services/songUsage'
import { useAppStore } from './useAppStore'

const PARIS = 'Europe/Paris'
const SINCE = '2026-11-01'
const dayOf = dayFormatter(PARIS)
/** Past services the portal shows (PortalSchedule), and as many as the API sends. */
const SERVED = 6
const PEOPLE = Array.from({ length: 12 }, (_, i) => `p${i}`)
const songs = Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, title: `Chant inventé ${i}`, author: '', ccli: i % 2 ? `${i}` : '' })) as Song[]
const types = [{ id: 'culte', name: 'Culte', category: 'culte' }, { id: 'jeunes', name: 'Jeunes', category: 'jeunes' }] as ServiceType[]
const teams: Team[] = ['louange', 'accueil'].map((id) => ({ id, name: id, tag: id, positions: ['a', 'b'], serviceTypeIds: ['culte', 'jeunes'] }))

/** Five years: one plan every Sunday, a second one the same day every third week, some late in the evening of the last day of a month. */
const ALL: Plan[] = Array.from({ length: 275 }, (_, w) => addDays('2021-10-03', w * 7))
  .flatMap((day, w) => [
    { day, time: '10:00', type: 'culte', w },
    ...(w % 3 ? [] : [{ day, time: '18:00', type: 'jeunes', w: w + 5 }]),
    ...(w % 4 ? [] : [{ day: addDays(`${day.slice(0, 7)}-01`, -1), time: '23:30', type: 'jeunes', w: w + 7 }]),
  ])
  .map(({ day, time, type, w }, n): Plan => ({
    id: `plan${String(n).padStart(3, '0')}`,
    serviceTypeId: type,
    title: `Célébration ${n}`,
    date: zonedInstant(day, time, PARIS)!,
    moment: time === '10:00' ? 'morning' : 'evening',
    items: [0, 1, 2].map((i) => ({ id: `${n}-${i}`, kind: 'song', title: `Titre ${(w + i) % 4}`, durationMin: 5 + i, ...((w + i) % 5 && { songId: `s${(w * 2 + i) % 9}` }) })),
    assignments: [0, 1, 2, 3].map((i) => ({ id: `${n}-a${i}`, personId: PEOPLE[(w + i * 5) % 12], teamId: teams[i % 2].id, position: i < 2 ? 'a' : 'b', status: (['confirmed', 'pending', 'declined'] as const)[(w + i) % 3] })),
  }))
  .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
const headcounts: Headcount[] = ALL.filter((p, n) => n % 2 && new Date(p.date) < new Date('2026-12-22')).map((p, n) => ({ id: `h${n}`, planId: p.id, total: 100 + n }))
const checkIns = ALL.filter((_, n) => n % 5 === 0).map((p, n) => ({ id: `c${n}`, personId: 'p1', eventId: p.id, eventName: p.title, date: p.date })) as CheckIn[]

const state = useAppStore.getState
let close: (() => void) | undefined
const plansHeld = async (scope?: 'plans' | `people/${string}`) => {
  if (scope) close = state().openHistory(scope)
  await state().load()
  return state().plans
}

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T10:00:00Z') })
})
afterAll(() => {
  vi.useRealTimers()
})
beforeEach(() => {
  state().clear()
  useAppStore.setState({ status: 'ready' })
  // What the API sends (checked in history.db.spec.ts): the admin is p0.
  const served = ALL.filter((p) => new Date(p.date) < new Date() && p.assignments.some((a) => a.personId === 'p0')).slice(-SERVED)
  const recent = ALL.filter((p) => dayOf(p.date) >= SINCE || served.includes(p))
  vi.spyOn(api, 'bootstrap').mockResolvedValue({ currentUserId: 'p0', timeZone: PARIS, people: [], checkIns: [], groupMessages: [], groupMeetings: [], donations: [], plans: recent, plansSince: SINCE } as unknown as BootstrapData)
  vi.spyOn(api, 'history').mockImplementation(async (scope): Promise<Partial<HistoryData>> => {
    if (scope === 'plans') return { plans: ALL }
    const id = scope.split('/')[1]
    return { checkIns: checkIns.filter((c) => c.personId === id), plans: ALL.filter((p) => p.assignments.some((a) => a.personId === id)) }
  })
})
afterEach(() => {
  close?.()
  close = undefined
  vi.restoreAllMocks()
})

describe('pages qui lisent toutes les célébrations', () => {
  it('le magasin les tient toutes, dans le même ordre ; sans la page, il lui en manque', async () => {
    expect((await plansHeld()).length).toBeLessThan(ALL.length)
    expect(await plansHeld('plans')).toEqual(ALL)
  })

  it('rapport des chants et son CSV, dernière date et nombre de fois de chaque chant', async () => {
    const plans = await plansHeld('plans')
    for (const period of [{ from: '2026-01-01', to: '2026-12-31' }, { from: '2022-03-01', to: '2024-02-29' }]) {
      const expected = buildSongReport(ALL, songs, period, PARIS)
      expect(expected.withCcli.length * expected.withoutCcli.length * expected.unlinked.length).toBeGreaterThan(0)
      expect(songReportCsv(buildSongReport(plans, songs, period, PARIS))).toBe(songReportCsv(expected))
    }
    expect([...songUsage(plans)]).toEqual([...songUsage(ALL)])
  })

  it('onglet Passées, plans par type, affectations par équipe', async () => {
    const figures = (plans: Plan[]) => ({
      past: plans.filter((p) => !isUpcoming(p.date)).map((p) => [p.id, staffing(p, teams)]),
      types: types.map((t) => plans.filter((p) => p.serviceTypeId === t.id).length),
      teams: teams.map((t) => plans.flatMap((p) => p.assignments).filter((a) => a.teamId === t.id).length),
    })
    expect(figures(await plansHeld('plans'))).toEqual(figures(ALL))
  })

  it('comptages, célébrations à compter, agenda d’un ancien mois', async () => {
    const held = calendarEntries([], await plansHeld('plans'), types)
    const all = calendarEntries([], ALL, types)
    expect(headcountRows(headcounts, all)).toHaveLength(headcounts.length)
    expect(headcountRows(headcounts, held)).toEqual(headcountRows(headcounts, all))
    expect(countableEntries(held, headcounts, new Date())).toEqual(countableEntries(all, headcounts, new Date()))
    expect(entriesByDay(held, PARIS)).toEqual(entriesByDay(all, PARIS))
  })

  it('ancien plan : conflits du jour et services du mois', async () => {
    const plans = await plansHeld('plans')
    for (const plan of ALL.filter((p) => dayOf(p.date) < SINCE).slice(-40)) {
      expect([...servicesThatMonth(plan, plans, PARIS)]).toEqual([...servicesThatMonth(plan, ALL, PARIS)])
      for (const id of PEOPLE) expect(conflictFor(id, plan, plans, [], PARIS)).toEqual(conflictFor(id, plan, ALL, [], PARIS))
    }
  })
})

it('fiche d’une personne : ses services et présences, sans lire les autres célébrations, et le magasin reste dans l’ordre', async () => {
  const plans = await plansHeld('people/p1')
  expect(plans.length).toBeLessThan(ALL.length)
  expect(plans).toEqual(ALL.filter((p) => plans.some((x) => x.id === p.id)))
  expect(participation('p1', plans, teams, state().checkIns)).toEqual(participation('p1', ALL, teams, checkIns))
})

describe('pages qui ne lisent rien de plus', () => {
  it('chaque plan récent : conflits du jour et services du mois, aux bornes du mois comprises', async () => {
    const plans = await plansHeld()
    const recent = ALL.filter((p) => !isBeforePlans(p.date, SINCE, PARIS))
    expect(recent.length).toBeGreaterThan(5)
    let conflicts = 0
    for (const plan of recent) {
      expect([...servicesThatMonth(plan, plans, PARIS)]).toEqual([...servicesThatMonth(plan, ALL, PARIS)])
      for (const id of PEOPLE) {
        const expected = conflictFor(id, plan, ALL, [], PARIS)
        conflicts += Number(expected.otherPlan !== undefined)
        expect(conflictFor(id, plan, plans, [], PARIS)).toEqual(expected)
      }
    }
    expect(conflicts).toBeGreaterThan(0)
  })

  it('grille, accueil, agenda du mois, pointage et services de l’admin dans son portail', async () => {
    const plans = await plansHeld()
    expect(buildGrid(plansWithin(plans, 12, PARIS), teams)).toEqual(buildGrid(plansWithin(ALL, 12, PARIS), teams))
    expect(plans.filter((p) => isUpcoming(p.date))).toEqual(ALL.filter((p) => isUpcoming(p.date)))
    const [held, all] = [plans, ALL].map((list) => entriesByDay(calendarEntries([], list, types), PARIS))
    for (const day of monthGrid('2026-12-22')) expect(held.get(day)).toEqual(all.get(day))
    const lastWeek = (list: Plan[]) => list.filter((p) => new Date(p.date).getTime() > Date.now() - 7 * 86_400_000)
    expect(lastWeek(plans)).toEqual(lastWeek(ALL))
    const [mine, everyone] = [plans, ALL].map((list) => participation('p0', list, teams, []))
    const upcoming = everyone.filter((x) => isUpcoming(x.date)).length
    expect(mine.slice(0, upcoming + SERVED)).toEqual(everyone.slice(0, upcoming + SERVED))
  })
})
