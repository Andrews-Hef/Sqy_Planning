import type { ListChoice, Person } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { defaultChoices, differences, relationText } from './mergeUtils'

const statuses: ListChoice[] = [
  { id: 'membre', name: 'Membre', color: 'blue' },
  { id: 'visiteur', name: 'Visiteur', color: 'amber' },
]

const person = (patch: Partial<Person> = {}): Person => ({
  id: 'k',
  firstName: 'Zoé',
  lastName: 'Exemple',
  gender: 'F',
  email: 'zoe@exemple.fr',
  phone: '',
  address: '',
  city: 'Lyon',
  status: 'membre',
  tags: ['Accueil'],
  joinedAt: '2024-05-01',
  ...patch,
})

describe('differences', () => {
  it('ne garde que les champs différents, dans l’ordre et en clair', () => {
    const other = person({ gender: 'M', status: 'visiteur', birthdate: '1990-02-03', tags: ['Accueil', 'Son'], notes: 'Note' })
    expect(differences(person(), other, statuses).map((d) => [d.field, d.kept, d.absorbed, d.canUnite])).toEqual([
      ['gender', 'Femme', 'Homme', false],
      ['birthdate', '', '3 février 1990', false],
      ['status', 'Membre', 'Visiteur', false],
      ['tags', 'Accueil', 'Accueil, Son', true],
      ['notes', '', 'Note', true],
    ])
  })
  it('ne propose rien pour deux fiches identiques', () => {
    expect(differences(person(), person({ id: 'a', notes: '' }), statuses)).toEqual([])
  })
})

describe('defaultChoices', () => {
  it('garde la fiche ouverte et réunit étiquettes et notes', () => {
    expect(defaultChoices(person(), person({ email: 'autre@exemple.fr', city: '' }))).toMatchObject({ email: 'kept', city: 'kept', tags: 'both', notes: 'both' })
  })
  it('complète une valeur vide avec celle de l’autre fiche', () => {
    expect(defaultChoices(person(), person({ phone: '06 00 00 00 00', birthdate: '1990-02-03' }))).toMatchObject({ phone: 'absorbed', birthdate: 'absorbed', address: 'kept' })
  })
  it('propose la première arrivée', () => {
    expect(defaultChoices(person(), person({ joinedAt: '2020-01-01' })).joinedAt).toBe('absorbed')
    expect(defaultChoices(person(), person({ joinedAt: '2025-01-01' })).joinedAt).toBe('kept')
  })
})

describe('relationText', () => {
  it('donne le total, le détail et les doublons', () => {
    expect(relationText({ key: 'donations', label: 'Dons', moved: 3, merged: 0, detail: '120,00 €' })).toBe('3 (120,00 €)')
    expect(relationText({ key: 'memberships', label: 'Groupes', moved: 1, merged: 2 })).toBe('3, dont 2 déjà sur les deux fiches')
  })
})
