import { describe, expect, it } from 'vitest'
import { formError, removalQuestion, toInput } from './customFieldForm'

describe('formulaire d’un champ personnalisé', () => {
  it('nettoie les noms, garde l’identifiant des choix existants et oublie les lignes vides', () => {
    const options = [{ key: '1', id: 'o1', name: ' Matin ' }, { key: '2', name: '' }, { key: '3', name: 'Soir' }]
    expect(toInput(' Créneau ', 'choice', options)).toEqual({ name: 'Créneau', options: [{ id: 'o1', name: 'Matin' }, { name: 'Soir' }] })
    expect(toInput('Langues', 'choices', options).options).toHaveLength(2)
    expect(toInput('Métier', 'text', options)).toEqual({ name: 'Métier', options: [] })
  })

  it('demande un nom, et au moins un choix pour une liste', () => {
    expect(formError(' ', 'text', [])).toContain('obligatoire')
    expect(formError('A', 'text', [])).toBe('')
    expect(formError('A', 'choice', [{ key: '1', name: ' ' }])).toContain('au moins un choix')
    expect(formError('A', 'choices', [])).toContain('au moins un choix')
    expect(formError('A', 'choice', [{ key: '1', name: 'X' }])).toBe('')
  })

  it('ne retire pas en silence un choix existant dont le nom est effacé', () => {
    expect(formError('A', 'choice', [{ key: '1', id: 'o1', name: '' }, { key: '2', name: 'X' }])).toContain('ne peut pas être vide')
  })

  it('dit combien de fiches perdent une valeur', () => {
    const field = { id: 'c1', name: 'Métier' }
    const value = (personId: string, fieldId = 'c1') => ({ personId, fieldId, value: false })
    expect(removalQuestion(field, [value('a'), value('b'), value('a', 'c2')], [])).toContain('effacée sur 2 fiches.')
    expect(removalQuestion(field, [value('a')], [])).toContain('effacée sur 1 fiche.')
    expect(removalQuestion(field, [value('a', 'c2')], [])).toContain('Aucune fiche ne l’utilise.')
  })

  it('nomme les listes qui ne s’afficheront plus', () => {
    const list = (name: string, fieldId: string) => ({ id: name, name, criteria: { custom: [{ fieldId, empty: true as const }] } })
    const ask = (...lists: ReturnType<typeof list>[]) => removalQuestion({ id: 'c1', name: 'Métier' }, [], lists)
    expect(ask(list('A', 'c1'), list('B', 'c2'))).toContain('La liste « A » ne s’affichera plus')
    expect(ask(list('A', 'c1'), list('B', 'c1'))).toContain('Les listes « A », « B » ne s’afficheront plus')
    expect(ask(list('B', 'c2'))).not.toContain('liste')
  })
})
