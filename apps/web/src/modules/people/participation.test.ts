import type { AssignmentStatus, CheckIn, Plan, Team } from '@rassemble/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { participation, participationSummary } from './participation'

const team: Team = { id: 't', name: 'Louange', tag: 'louange', positions: ['Chant'], serviceTypeIds: ['culte'] }
const plan = (id: string, date: string, status: AssignmentStatus, personId = 'moi'): Plan => ({
  id,
  title: id,
  date,
  moment: 'morning',
  serviceTypeId: 'culte',
  items: [],
  assignments: [{ id: `a-${id}`, personId, teamId: team.id, position: 'Chant', status }],
})

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2027-01-20T12:00:00Z'))
})
afterEach(() => vi.useRealTimers())

describe('participationSummary', () => {
  it('compte les services passés confirmés ou en attente et les affiche dans l’historique, sans les refus', () => {
    const plans = [
      plan('confirmé', '2027-01-03T09:00:00Z', 'confirmed'),
      plan('en attente', '2027-01-10T09:00:00Z', 'pending'),
      plan('refusé', '2027-01-17T09:00:00Z', 'declined'),
      plan('refus à venir', '2027-01-24T09:00:00Z', 'declined'),
      plan('confirmé à venir', '2027-01-31T09:00:00Z', 'confirmed'),
      plan('autre personne', '2027-01-17T09:00:00Z', 'confirmed', 'autre'),
    ]
    const checkIns: CheckIn[] = [{ id: 'c', personId: 'moi', date: '2027-01-17T09:00:00Z', eventName: 'Rencontre' }]
    const summary = participationSummary(participation('moi', plans, [team], checkIns))

    expect(summary.servedCount).toBe(2)
    expect(summary.attendedCount).toBe(1)
    expect(summary.past).toMatchObject([
      { kind: 'checkin', eventName: 'Rencontre' },
      { kind: 'serve', planId: 'en attente', status: 'pending' },
      { kind: 'serve', planId: 'confirmé', status: 'confirmed' },
    ])
    expect(summary.past).toHaveLength(3)
    expect(summary.upcoming).toMatchObject([
      { kind: 'serve', planId: 'refus à venir', status: 'declined' },
      { kind: 'serve', planId: 'confirmé à venir', status: 'confirmed' },
    ])
  })

  it('un seul service refusé dans le passé donne un compteur à zéro et un historique vide', () => {
    const summary = participationSummary(participation('moi', [plan('refusé', '2027-01-17T09:00:00Z', 'declined')], [team], []))
    expect(summary).toEqual({ servedCount: 0, attendedCount: 0, past: [], upcoming: [] })
  })
})
