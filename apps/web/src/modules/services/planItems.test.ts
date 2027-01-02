import type { Person, Plan, PlanItem, Song } from '@rassemble/shared'
import { expect, it } from 'vitest'
import { cleanPart, leadFromText, planRoles, technicalText, titleWithSong } from './planItems'

const person = (id: string, firstName: string, lastName: string) => ({ id, firstName, lastName }) as Person
const item = (id: string, rest: Partial<PlanItem>): PlanItem => ({ id, kind: 'item', title: id, durationMin: 5, ...rest })

it('un nom tapé devient une fiche seulement quand une seule personne le porte', () => {
  const people = [person('1', 'Zoé', 'Petit'), person('2', 'Léa', 'Roy'), person('3', 'Léa', 'Roy')]
  expect(leadFromText('  zoe  petit ', people)).toEqual({ personId: '1' })
  expect(leadFromText('Léa Roy', people)).toEqual({ leadName: 'Léa Roy' })
  expect(leadFromText('Zoé Petit et Léa', people)).toEqual({ leadName: 'Zoé Petit et Léa' })
  expect(leadFromText('  ', people)).toEqual({})
})

it('chaque rôle paraît une fois, dans l’ordre du déroulé', () => {
  expect(planRoles([item('a', {}), item('b', { role: 'Chantres', personId: '1' }), item('c', { role: 'Prédicateur' }), item('d', { role: 'Chantres' })])).toEqual([
    { role: 'Chantres', personId: '1', leadName: undefined },
    { role: 'Prédicateur', personId: undefined, leadName: undefined },
  ])
})

it('choisir un chant garde le nom du moment, et remplace le titre du chant précédent', () => {
  const song = (title: string) => ({ title }) as Song
  expect(titleWithSong('Chant de repentance', song('B'))).toBe('Chant de repentance')
  expect(titleWithSong('A', song('B'), song('A'))).toBe('B')
  expect(titleWithSong(' ', song('B'))).toBe('B')
  expect(titleWithSong('A', undefined, song('A'))).toBe('A')
})

it('rien de vide n’est enregistré', () => {
  expect(cleanPart({ description: ' ', needs: [], technicalNotes: '', media: [] })).toEqual({})
  expect(cleanPart({ needs: ['lectern', 'handheldMic'], media: [{ label: ' Vidéo ', url: ' ' }] })).toMatchObject({ needs: ['handheldMic', 'lectern'], media: [{ label: 'Vidéo' }] })
})

it('la fiche technique donne l’heure, la personne, le matériel et les liens, sans les autres lignes', () => {
  const plan = {
    date: new Date(2027, 0, 9, 9, 30).toISOString(),
    items: [item('Accueil', {}), item('Histoire', { personId: '1', needs: ['handheldMic'], technicalNotes: 'Deux micros', media: [{ label: 'Vidéo', url: 'https://exemple.org' }] })],
  } as Plan
  const text = technicalText(plan, new Map([['1', person('1', 'Zoé', 'Petit')]]))
  expect(text).toMatch(/35 Histoire \(Zoé Petit\)\n {2}Matériel : Micro à main sans fil\n {2}Deux micros\n {2}À projeter : Vidéo https:\/\/exemple.org$/)
  expect(text).not.toContain('Accueil')
})
