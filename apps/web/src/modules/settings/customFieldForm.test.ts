import { describe, expect, it } from 'vitest'
import { formError, removalQuestion, toInput } from './customFieldForm'

describe('formulaire d’un champ personnalisé', () => {
  it('nettoie les noms, garde l’identifiant des choix existants et oublie les lignes vides', () => {
    const options = [{ key: '1', id: 'o1', name: ' Matin ' }, { key: '2', name: '' }, { key: '3', name: 'Soir' }]
    expect(toInput(' Créneau ', 'choice', options)).toEqual({ name: 'Créneau', options: [{ id: 'o1', name: 'Matin' }, { name: 'Soir' }] })
    expect(toInput('Métier', 'text', options)).toEqual({ name: 'Métier', options: [] })
  })

  it('demande un nom, et au moins un choix pour une liste', () => {
    expect(formError(' ', 'text', [])).toContain('obligatoire')
    expect(formError('A', 'text', [])).toBe('')
    expect(formError('A', 'choice', [{ key: '1', name: ' ' }])).toContain('au moins un choix')
    expect(formError('A', 'choice', [{ key: '1', name: 'X' }])).toBe('')
  })

  it('ne retire pas en silence un choix existant dont le nom est effacé', () => {
    expect(formError('A', 'choice', [{ key: '1', id: 'o1', name: '' }, { key: '2', name: 'X' }])).toContain('ne peut pas être vide')
  })

  it('dit combien de fiches perdent une valeur', () => {
    const field = { id: 'c1', name: 'Métier' }
    const value = (personId: string, fieldId = 'c1') => ({ personId, fieldId, value: false })
    expect(removalQuestion(field, [value('a'), value('b'), value('a', 'c2')])).toContain('effacée sur 2 fiches.')
    expect(removalQuestion(field, [value('a')])).toContain('effacée sur 1 fiche.')
    expect(removalQuestion(field, [value('a', 'c2')])).toContain('Aucune fiche ne l’utilise.')
  })
})
