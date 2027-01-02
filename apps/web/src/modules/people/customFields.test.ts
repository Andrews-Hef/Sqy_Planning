import type { CustomField, PersonCustomValue } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { changedValues, customDifferences, customErrors, customText, lostValues, valuesOf, withValues, type CustomValues } from './customFields'

const TEXT: CustomField = { id: 't', name: 'Métier', type: 'text', options: [] }
const DATE: CustomField = { id: 'd', name: 'Charte', type: 'date', options: [] }
const FLAG: CustomField = { id: 'b', name: 'Permis', type: 'boolean', options: [] }
const CHOICE: CustomField = { id: 'c', name: 'Taille', type: 'choice', options: [{ id: 's', name: 'S' }, { id: 'm', name: 'M' }] }
const CHOICES: CustomField = { id: 'l', name: 'Langues', type: 'choices', options: [{ id: 'fr', name: 'Français' }, { id: 'en', name: 'Anglais' }] }
const FIELDS = [TEXT, DATE, FLAG, CHOICE, CHOICES]
const ALL: PersonCustomValue[] = [
  { personId: 'p1', fieldId: 't', value: 'Graphiste' },
  { personId: 'p1', fieldId: 'b', value: false },
  { personId: 'p2', fieldId: 't', value: 'Cuisinière' },
  { personId: 'p2', fieldId: 'b', value: false },
  { personId: 'p2', fieldId: 'c', value: 'm' },
]

describe('customText', () => {
  it('écrit chaque type en clair, et distingue « non » de « pas renseigné »', () => {
    expect(customText(TEXT, 'Graphiste')).toBe('Graphiste')
    expect(customText(DATE, '2026-09-06')).toBe('6 septembre 2026')
    expect(customText(FLAG, true)).toBe('Oui')
    expect(customText(FLAG, false)).toBe('Non')
    expect(customText(CHOICE, 'm')).toBe('M')
    expect(customText(CHOICES, ['en', 'fr'])).toBe('Français, Anglais')
    for (const f of FIELDS) expect(customText(f, undefined)).toBe('')
  })
})

describe('changedValues', () => {
  it('n’envoie que ce qui change, avec la valeur à l’ouverture, et null pour vider', () => {
    const before = valuesOf(ALL, 'p1')
    expect(changedValues(FIELDS, before, before)).toEqual([])
    expect(changedValues(FIELDS, before, { ...before, t: '  ', b: undefined, c: 's' })).toEqual([
      { fieldId: 't', value: null, previous: 'Graphiste' },
      { fieldId: 'b', value: null, previous: false },
      { fieldId: 'c', value: 's', previous: null },
    ])
    expect(changedValues(FIELDS, {}, { b: false, t: '', d: '' })).toEqual([{ fieldId: 'b', value: false, previous: null }])
  })

  it('plusieurs choix : l’ordre des clics ne compte pas, tout décocher vide le champ, un choix retiré entre-temps n’est pas envoyé', () => {
    const before = { l: ['en', 'fr'] }
    expect(changedValues(FIELDS, before, { l: ['fr', 'en'] })).toEqual([])
    expect(changedValues(FIELDS, before, { l: [] })).toEqual([{ fieldId: 'l', value: null, previous: ['en', 'fr'] }])
    expect(changedValues(FIELDS, {}, { l: [] })).toEqual([])
    expect(changedValues(FIELDS, {}, { l: ['fr', 'parti', 'en'] })).toEqual([{ fieldId: 'l', value: ['en', 'fr'], previous: null }])
  })

  it('laisse de côté un champ supprimé pendant la saisie', () => {
    expect(changedValues([FLAG], {}, { t: 'x', b: true })).toEqual([{ fieldId: 'b', value: true, previous: null }])
  })
})

describe('lostValues', () => {
  const lost = (after: CustomValues, left = [FLAG]) => lostValues(FIELDS, left, { t: 'Graphiste', d: '2026-09-06' }, after)

  it('nomme chaque saisie dont le champ a été supprimé, en clair', () => {
    expect(lost({ t: ' Boulangère ', c: 'm', b: true })).toEqual(['« Métier » (Boulangère)', '« Taille » (M)'])
    expect(lost({ b: false }, [])).toEqual(['« Permis » (Non)'])
  })

  it('ne dit rien d’un champ inchangé, vidé, ou toujours là', () => {
    expect(lost({ t: 'Graphiste ', d: '2026-09-06' })).toEqual([])
    expect(lost({ t: ' ', d: undefined })).toEqual([])
    expect(lost({ t: 'Boulangère' }, FIELDS)).toEqual([])
  })
})

describe('customErrors', () => {
  it('signale une année mal tapée, pas une date vide', () => {
    expect(Object.keys(customErrors(FIELDS, { d: '0202-01-01' }))).toEqual(['d'])
    expect(customErrors(FIELDS, { d: '2026-01-01', t: '0' })).toEqual({})
    expect(customErrors(FIELDS, { d: '' })).toEqual({})
  })
})

describe('withValues', () => {
  it('ne touche que les champs envoyés de cette fiche', () => {
    const next = withValues(ALL, 'p1', [{ fieldId: 't', value: null }, { fieldId: 'c', value: 's' }])
    expect(valuesOf(next, 'p1')).toEqual({ b: false, c: 's' })
    expect(valuesOf(next, 'p2')).toEqual(valuesOf(ALL, 'p2'))
  })
})

describe('customDifferences', () => {
  it('ne demande que les champs remplis des deux côtés avec des valeurs différentes', () => {
    expect(customDifferences(FIELDS, ALL, 'p1', 'p2')).toEqual([{ field: 't', label: 'Métier', kept: 'Graphiste', absorbed: 'Cuisinière', canUnite: false }])
    const languages = (...both: string[][]) => both.map((value, i) => ({ personId: `p${i + 1}`, fieldId: 'l', value }))
    expect(customDifferences(FIELDS, languages(['en', 'fr'], ['en', 'fr']), 'p1', 'p2')).toEqual([])
    expect(customDifferences(FIELDS, languages(['fr'], ['en', 'fr']), 'p1', 'p2')).toMatchObject([{ kept: 'Français', absorbed: 'Français, Anglais' }])
  })
})
