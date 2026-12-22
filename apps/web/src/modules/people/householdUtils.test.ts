import type { Household, Person } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { ageOn, householdMembers, suggestedRole, withoutHouseholdMember } from './householdUtils'

const person = (id: string, firstName: string): Person => ({ id, firstName, lastName: 'Test', email: '', phone: '', address: '', city: '', status: 'membre' })
const households: Household[] = [
  { id: 'f1', name: 'Un', members: [{ personId: 'a', role: 'enfant' }, { personId: 'b', role: 'adulte' }, { personId: 'c', role: 'adulte' }] },
  { id: 'f2', name: 'Deux', members: [{ personId: 'd', role: 'adulte' }] },
]

describe('ageOn', () => {
  it('change le jour de l’anniversaire, le 1er mars pour un 29 février hors année bissextile', () => {
    expect(['2026-12-20', '2026-12-21'].map((day) => ageOn('1990-12-21', day))).toEqual([35, 36])
    expect(['2027-02-28', '2027-03-01'].map((day) => ageOn('2000-02-29', day))).toEqual([26, 27])
  })
})

describe('suggestedRole', () => {
  it('propose enfant jusqu’à la veille des 18 ans', () => {
    expect(suggestedRole('2008-12-22', '2026-12-21')).toBe('enfant')
    expect(suggestedRole('2008-12-21', '2026-12-21')).toBe('adulte')
  })
  it('propose adulte sans date de naissance', () => {
    expect(suggestedRole(undefined, '2026-12-21')).toBe('adulte')
  })
})

describe('householdMembers', () => {
  it('place les adultes d’abord, par prénom, et ignore une fiche absente', () => {
    const people = new Map([person('a', 'Anna'), person('b', 'Zoé'), person('c', 'Élie')].map((p) => [p.id, p]))
    expect(householdMembers(households[0], people).map((m) => m.person.firstName)).toEqual(['Élie', 'Zoé', 'Anna'])
    expect(householdMembers(households[1], people)).toEqual([])
  })
})

describe('withoutHouseholdMember', () => {
  it('retire la personne et garde les autres', () => {
    expect(withoutHouseholdMember(households, 'a').map((h) => h.members.map((m) => m.personId))).toEqual([['b', 'c'], ['d']])
  })
  it('fait disparaître un foyer vide', () => {
    expect(withoutHouseholdMember(households, 'd').map((h) => h.id)).toEqual(['f1'])
  })
})
