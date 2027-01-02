import type { ChoiceList, ListChoice } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { DEFAULT_CHOICES } from '../common/defaults'
import { CHOICE_LISTS, keptReason, nameRefusal, replacementRefusal, usesText } from '../list-choices/rules'
import { findChoice } from '../people/import'

const choice = (id: string, name = id): ListChoice => ({ id, name, color: 'blue' })

describe('listes déroulantes', () => {
  it('les choix cités par une règle du code ne se retirent pas, et chacun dit pourquoi en une phrase', () => {
    const kept = (list: ChoiceList) => DEFAULT_CHOICES[list].filter((c) => keptReason(list, c.id)).map((c) => c.id)
    expect(Object.fromEntries(CHOICE_LISTS.map((list) => [list, kept(list)]))).toEqual({
      statuses: ['membre', 'visiteur', 'inactif'],
      eventCategories: ['culte', 'priere', 'communaute'],
      groupCategories: ['maison', 'equipe'],
    })
    expect(keptReason('statuses', 'inactif')).toMatch(/^[^.]+\.$/)
    expect(keptReason('statuses', 'culte')).toBeUndefined()
    expect(keptReason('statuses', 'constructor')).toBeUndefined()
  })

  it('deux noms que la casse, les accents ou la ponctuation distinguent seuls sont les mêmes', () => {
    const others = [choice('a', 'Étude biblique'), choice('b', '群')]
    expect(nameRefusal('ETUDE  BIBLIQUE', others)).toBe('Cette liste contient déjà « Étude biblique ».')
    expect(nameRefusal('Etude-biblique !', others)).not.toBeNull()
    expect(nameRefusal('群', others)).not.toBeNull()
    expect(nameRefusal('Étude', others)).toBeNull()
    expect(nameRefusal('!!', [choice('c', '??')])).toBeNull()
  })

  it('un choix utilisé demande un remplaçant, qui existe encore et n’est pas lui', () => {
    const [a, b] = [choice('a'), choice('b')]
    expect(replacementRefusal(a, [a, b], undefined, '')).toBeNull()
    expect(replacementRefusal(a, [a, b], undefined, '2 fiches')).toContain('2 fiches')
    expect(replacementRefusal(a, [a, b], 'a', '')).not.toBeNull()
    expect(replacementRefusal(a, [a, b], 'parti', '2 fiches')).toContain('n’existe plus')
    expect(replacementRefusal(a, [a, b], 'b', '2 fiches')).toBeNull()
  })

  it('compte ce qui utilise un choix, en toutes lettres', () => {
    const counts = (people: number, types: number, lists: number) => [{ count: people, words: ['fiche', 'fiches'] }, { count: types, words: ['type', 'types'] }, { count: lists, words: ['liste', 'listes'] }] as const
    expect(usesText([...counts(0, 0, 0)])).toBe('')
    expect(usesText([...counts(1, 0, 0)])).toBe('1 fiche')
    expect(usesText([...counts(3, 0, 1)])).toBe('3 fiches et 1 liste')
    expect(usesText([...counts(3, 1, 2)])).toBe('3 fiches, 1 type et 2 listes')
  })

  it('un import reconnaît un nom ajouté, un choix renommé par son ancien nom, et préfère toujours le nom actuel', () => {
    const words = { visiteur: ['visiteuse'] }
    const choices = [choice('visiteur', 'Invité'), choice('1234', 'Ami de l’église')]
    expect(['INVITE', 'visiteur', 'Visiteuse', 'ami de l eglise', 'Membre', '?'].map((v) => findChoice(v, choices, words))).toEqual(['visiteur', 'visiteur', 'visiteur', '1234', null, null])
    expect(findChoice('Visiteuse', [...choices, choice('5678', 'Visiteuse')], words)).toBe('5678')
    // A word of a choice removed since means nothing any more.
    expect(findChoice('Visiteuse', [choice('1234', 'Ami')], words)).toBeNull()
  })
})
