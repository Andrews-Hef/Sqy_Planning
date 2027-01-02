import type { Assignment, OpenPosition, Person, Plan, Team } from '@rassemble/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { assignmentsNotice, canOpen, conflictFor, isInTeam, offersFor, postStates, seatsLeft, seatsLeftLabel, staffing } from './planUtils'
import { servicesThatMonth } from './proposalUtils'

const team: Team = { id: 'louange', name: 'Louange', tag: 'Louange', positions: ['Chant'], serviceTypeIds: ['culte'], leaderId: 'chef' }
const person = (over: Partial<Person> = {}): Person => ({ id: 'moi', firstName: 'A', lastName: 'B', email: '', phone: '', address: '', city: '', status: 'membre', tags: ['Louange'], ...over })
const plan = (id: string, date: string, assignments: Partial<Assignment>[] = []): Plan => ({
  id,
  serviceTypeId: 'culte',
  title: id,
  date,
  moment: 'morning',
  items: [],
  assignments: assignments.map((a, i) => ({ id: `${id}-${i}`, personId: `p${i}`, teamId: 'louange', position: 'Chant', status: 'confirmed', ...a })),
})
const open = (planId: string, seats = 2): OpenPosition => ({ id: `o-${planId}`, planId, teamId: 'louange', position: 'Chant', seats })

describe('canOpen', () => {
  const now = new Date('2026-12-21T12:00:00Z')
  const next = plan('a', '2026-12-27T09:00:00Z')

  it('accepte un poste de l’équipe sur une célébration à venir', () => {
    expect(canOpen(next, team, 'Chant', now)).toBe(true)
  })

  it('refuse une célébration passée, un poste retiré ou une équipe d’un autre type', () => {
    expect(canOpen(plan('a', '2026-12-20T09:00:00Z'), team, 'Chant', now)).toBe(false)
    expect(canOpen(next, team, 'Flûte', now)).toBe(false)
    expect(canOpen(next, { ...team, serviceTypeIds: ['jeunes'] }, 'Chant', now)).toBe(false)
  })
})

describe('assignmentsNotice', () => {
  it('annonce les bénévoles perdus avec le plan, sans les refus', () => {
    expect(assignmentsNotice(plan('a', '2026-12-27T09:00:00Z', [{}, { status: 'pending' }, { status: 'declined' }]))).toContain('2 affectations seront supprimées')
    expect(assignmentsNotice(plan('a', '2026-12-27T09:00:00Z', [{ status: 'declined' }]))).toBe('')
  })
})

describe('staffing', () => {
  it('un poste retiré de l’équipe ne compte plus quand il n’y reste que des refus', () => {
    const on = (status: Assignment['status']) => staffing(plan('a', '2026-12-27T09:00:00Z', [{ position: 'Flûte', status }]), [team]).needed
    expect([on('declined'), on('pending'), on('confirmed')]).toEqual([1, 2, 2])
  })
})

describe('seatsLeft', () => {
  it('compte les confirmés et les demandes en attente, pas les refus ni les autres postes', () => {
    const p = plan('a', '2026-12-27T09:00:00Z', [{}, { status: 'pending' }, { status: 'declined' }, { position: 'Piano' }])
    expect(seatsLeft(open('a', 3), p)).toBe(1)
    expect(seatsLeft(open('a', 1), p)).toBe(0)
  })

  it('s’écrit en français', () => {
    expect([0, 1, 2].map(seatsLeftLabel)).toEqual(['complet', '1 place libre', '2 places libres'])
  })
})

describe('isInTeam', () => {
  it('retient l’étiquette de l’équipe ou son responsable, jamais une fiche inactive', () => {
    expect(isInTeam(person(), team)).toBe(true)
    expect(isInTeam(person({ id: 'chef', tags: [] }), team)).toBe(true)
    expect(isInTeam(person({ tags: ['Accueil'] }), team)).toBe(false)
    expect(isInTeam(person({ status: 'inactif' }), team)).toBe(false)
  })
})

describe('offersFor', () => {
  it('range par date et laisse de côté les célébrations où la personne sert déjà', () => {
    const plans = [
      plan('déjà', '2026-12-27T09:00:00Z', [{ personId: 'moi', position: 'Piano', status: 'pending' }]),
      plan('tard', '2027-01-10T09:00:00Z'),
      plan('refusé', '2027-01-03T09:00:00Z', [{ personId: 'moi', status: 'declined' }]),
    ]
    const offers = offersFor(person(), [open('déjà'), open('tard'), open('refusé'), open('inconnu')], plans, [team])
    expect(offers.map((o) => [o.plan.id, o.left])).toEqual([
      ['refusé', 2],
      ['tard', 2],
    ])
  })

  it('ne propose rien des autres équipes', () => {
    expect(offersFor(person({ tags: [] }), [open('a')], [plan('a', '2027-01-03T09:00:00Z')], [team])).toEqual([])
  })
})

describe('conflictFor', () => {
  const PARIS = 'Europe/Paris'
  const evening = plan('soir', '2026-12-23T18:30:00Z')
  const away = (day: string) => [{ id: 'u', personId: 'moi', startDate: day, endDate: day, reason: '' }]
  afterEach(() => vi.unstubAllEnvs())
  const deviceDay = (iso: string) => new Date(iso).getDate()

  it('compare avec le jour de l’église, même si l’appareil est dans un autre fuseau', () => {
    vi.stubEnv('TZ', 'Pacific/Auckland')
    expect(deviceDay(evening.date)).toBe(24)
    expect(conflictFor('moi', evening, [], away('2026-12-23'), PARIS).unavailable).toBeDefined()
    expect(conflictFor('moi', evening, [], away('2026-12-24'), PARIS)).toEqual({})
  })

  it('signale un autre service du même jour à l’église, pas une demande refusée', () => {
    vi.stubEnv('TZ', 'Pacific/Auckland')
    const morning = (status: Assignment['status']) => plan('matin', '2026-12-23T09:00:00Z', [{ personId: 'moi', status }])
    // On this device the two services are on different days.
    expect(deviceDay('2026-12-23T09:00:00Z')).toBe(23)
    expect(conflictFor('moi', evening, [evening, morning('pending')], [], PARIS).otherPlan?.plan.id).toBe('matin')
    expect(conflictFor('moi', evening, [evening, morning('declined')], [], PARIS)).toEqual({})
    // The next day at the church, the same day on this device.
    const nextDay = plan('lendemain', '2026-12-24T09:00:00Z', [{ personId: 'moi' }])
    expect(deviceDay(nextDay.date)).toBe(deviceDay(evening.date))
    expect(conflictFor('moi', evening, [evening, nextDay], [], PARIS)).toEqual({})
  })

  it('compte toute la journée de 25 heures du changement d’heure, et pas la minute d’après', () => {
    const first = plan('minuit', '2026-10-24T22:00:00Z')
    const at = (iso: string) => plan('autre', iso, [{ personId: 'moi' }])
    expect(conflictFor('moi', first, [at('2026-10-25T22:59:00Z')], [], PARIS).otherPlan).toBeDefined()
    expect(conflictFor('moi', first, [at('2026-10-25T23:00:00Z')], [], PARIS)).toEqual({})
  })

  it('ne cherche pas le jour de chaque célébration de plusieurs années', () => {
    const years = Array.from({ length: 400 }, (_, week) => plan(`p${week}`, new Date(Date.parse(evening.date) - week * 7 * 86_400_000).toISOString(), [{ personId: 'moi' }]))
    const written = vi.spyOn(Intl.DateTimeFormat.prototype as { readonly format: unknown }, 'format', 'get')
    try {
      expect(conflictFor('moi', evening, years, [], PARIS).otherPlan?.plan.id).toBe('p0')
      expect(servicesThatMonth(evening, years, PARIS).get('moi')).toBe(4)
      expect(written.mock.calls.length).toBeLessThan(20)
    } finally {
      written.mockRestore()
    }
  })
})

describe('postStates', () => {
  const band = { ...team, positions: ['Chant', 'Basse', 'Batterie', 'Clavier'] }
  const day = '2027-01-03T09:30:00Z'

  it('compte chaque poste une fois, les réponses données d’abord', () => {
    const p = plan('a', day, [{ position: 'Batterie', status: 'declined' }, { position: 'Basse', status: 'pending' }, { position: 'Chant' }, { position: 'Chant', status: 'pending' }])
    expect(postStates(p, [band])).toEqual(['confirmed', 'pending', 'declined', 'empty'])
  })

  it('ne montre plus un refus dès qu’une autre personne est demandée', () => {
    const p = plan('a', day, [{ status: 'declined' }, { status: 'pending' }])
    expect(postStates(p, [team])).toEqual(['pending'])
  })

  it('ignore les équipes d’un autre type de célébration', () => {
    expect(postStates(plan('a', day), [{ ...band, serviceTypeIds: ['jeunes'] }])).toEqual([])
  })
})
