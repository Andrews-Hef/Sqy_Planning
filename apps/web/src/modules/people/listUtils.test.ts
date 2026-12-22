import type { ListCriteria } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { describeCriteria, toCriteria, toListForm } from './listUtils'

const full: Required<ListCriteria> = {
  status: 'visiteur',
  tags: { values: ['Louange', 'Son'], match: 'any' },
  city: 'Lyon',
  groupId: 'g1',
  teamId: 't1',
  age: { min: 0, max: 25 },
  joined: { from: '2026-01-01', to: '2026-06-30' },
  missing: ['email', 'phone'],
  household: false,
}
const groups = [{ id: 'g1', name: 'Jeunes adultes' }]
const teams = [{ id: 't1', name: 'Technique' }]

describe('formulaire d’une liste', () => {
  it('aller-retour : les critères reviennent intacts, 0 an et « sans foyer » compris', () => {
    expect(toCriteria(toListForm(full))).toEqual(full)
    expect(toCriteria(toListForm({ ...full, household: true })).household).toBe(true)
  })

  it('un champ vide n’est pas un critère', () => {
    expect(toCriteria(toListForm({}))).toEqual({})
    expect(toCriteria({ ...toListForm({}), city: '  ' })).toEqual({})
  })

  it('garde une seule borne', () => {
    const criteria = { age: { min: 18 }, joined: { to: '2026-06-30' } }
    expect(toCriteria(toListForm(criteria))).toEqual(criteria)
  })
})

describe('describeCriteria', () => {
  it('décrit chaque critère', () => {
    expect(describeCriteria(full, groups, teams)).toEqual([
      'Statut : Visiteur',
      'Tags : Louange ou Son',
      'Ville : Lyon',
      'Groupe : Jeunes adultes',
      'Équipe : Technique',
      'De 0 à 25 ans',
      'Arrivée du 1er janvier 2026 au 30 juin 2026',
      'Sans e-mail ni téléphone',
      'Sans foyer',
    ])
  })

  it('bornes ouvertes, tous les tags', () => {
    const texts = (c: ListCriteria) => describeCriteria(c, [], [])
    expect(texts({ age: { min: 18 } })).toEqual(['À partir de 18 ans'])
    expect(texts({ age: { max: 0 } })).toEqual(['Jusqu’à 0 ans'])
    expect(texts({ joined: { from: '2026-01-01' } })).toEqual(['Arrivée depuis le 1er janvier 2026'])
    expect(texts({ joined: { to: '2026-01-01' } })).toEqual(['Arrivée jusqu’au 1er janvier 2026'])
    expect(texts({ tags: { values: ['A', 'B'], match: 'all' } })).toEqual(['Tags : A et B'])
  })

  it('dit qu’un groupe ou une équipe n’existe plus', () => {
    expect(describeCriteria({ groupId: 'x', teamId: 'y' }, groups, teams)).toEqual(['Groupe : supprimé', 'Équipe : supprimée'])
  })
})
