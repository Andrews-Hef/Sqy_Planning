import type { CustomField, ListCriteria } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { conditionOf, CUSTOM_CONDITIONS, describeCriteria, toCriteria, toListForm, withCondition } from './listUtils'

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
  custom: [
    { fieldId: 'metier', contains: 'électr' },
    { fieldId: 'charte', from: '2026-01-01' },
    { fieldId: 'permis', flag: false },
    { fieldId: 'taille', options: ['m', 'l'] },
  ],
}
const fields: CustomField[] = [
  { id: 'metier', name: 'Métier', type: 'text', options: [] },
  { id: 'charte', name: 'Charte', type: 'date', options: [] },
  { id: 'permis', name: 'Permis', type: 'boolean', options: [] },
  { id: 'taille', name: 'Taille', type: 'choice', options: [{ id: 'm', name: 'M' }, { id: 'l', name: 'L' }] },
]
const groups = [{ id: 'g1', name: 'Jeunes adultes' }]
const teams = [{ id: 't1', name: 'Technique' }]
const lists = { statuses: [{ id: 'visiteur', name: 'Visiteur', color: 'amber' as const }], groups, teams, customFields: fields }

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

describe('critères sur les champs personnalisés', () => {
  it('chaque condition proposée donne un critère reconnu', () => {
    for (const conditions of Object.values(CUSTOM_CONDITIONS)) {
      for (const [condition] of conditions) expect(withCondition([], 'x', condition).map(conditionOf)).toEqual([condition])
    }
  })

  it('changer de condition remplace la précédente, « peu importe » retire le critère', () => {
    const custom = withCondition(full.custom, 'metier', 'empty')
    expect(custom.filter((c) => c.fieldId === 'metier')).toEqual([{ fieldId: 'metier', empty: true }])
    expect(custom).toHaveLength(4)
    expect(withCondition(custom, 'metier', '')).toHaveLength(3)
  })

  it('une condition laissée vide part quand même, pour être refusée', () => {
    const custom = [...withCondition([], 'metier', 'contains'), ...withCondition([], 'charte', 'period')]
    expect(toCriteria({ ...toListForm({}), custom })).toEqual({ custom: [{ fieldId: 'metier', contains: '' }, { fieldId: 'charte' }] })
  })

  it('dit qu’un champ ou un choix n’existe plus', () => {
    const custom = [{ fieldId: 'parti', empty: true as const }, { fieldId: 'taille', options: ['m', 'parti'] }, { fieldId: 'permis', empty: true as const }]
    expect(describeCriteria({ custom }, lists)).toEqual(['Champ personnalisé : supprimé', 'Taille : M ou choix supprimé', 'Permis : non renseigné'])
  })
})

describe('describeCriteria', () => {
  it('décrit chaque critère', () => {
    expect(describeCriteria(full, lists)).toEqual([
      'Statut : Visiteur',
      'Tags : Louange ou Son',
      'Ville : Lyon',
      'Groupe : Jeunes adultes',
      'Équipe : Technique',
      'De 0 à 25 ans',
      'Arrivée du 1er janvier 2026 au 30 juin 2026',
      'Sans e-mail ni téléphone',
      'Sans foyer',
      'Métier : contient « électr »',
      'Charte : depuis le 1er janvier 2026',
      'Permis : non',
      'Taille : M ou L',
    ])
  })

  it('bornes ouvertes, tous les tags', () => {
    const texts = (c: ListCriteria) => describeCriteria(c, lists)
    expect(texts({ age: { min: 18 } })).toEqual(['À partir de 18 ans'])
    expect(texts({ age: { max: 0 } })).toEqual(['Jusqu’à 0 ans'])
    expect(texts({ joined: { from: '2026-01-01' } })).toEqual(['Arrivée depuis le 1er janvier 2026'])
    expect(texts({ joined: { to: '2026-01-01' } })).toEqual(['Arrivée jusqu’au 1er janvier 2026'])
    expect(texts({ tags: { values: ['A', 'B'], match: 'all' } })).toEqual(['Tags : A et B'])
  })

  it('dit qu’un statut, un groupe ou une équipe n’existe plus', () => {
    expect(describeCriteria({ status: 'x', groupId: 'x', teamId: 'y' }, lists)).toEqual(['Statut : supprimé', 'Groupe : supprimé', 'Équipe : supprimée'])
  })
})
