import { describe, expect, it } from 'vitest'
import { changedFields, changesSince, startAgain } from './changes'

const opened: { title: string; tempo?: number; list: { name: string }[] } = { title: 'A', list: [{ name: 'x' }] }

describe('changements d’un formulaire', () => {
  it('ne garde que les champs changés, avec leur valeur à l’ouverture', () => {
    expect(changesSince(opened, { title: 'A', list: [{ name: 'y' }] })).toEqual({ list: [{ name: 'y' }], previous: { list: [{ name: 'x' }] } })
    expect(changedFields(opened, { ...opened, list: [{ name: 'x' }] })).toEqual({})
  })

  it('un champ rempli ou vidé est un changement', () => {
    expect(changesSince(opened, { tempo: 80 })).toEqual({ tempo: 80, previous: { tempo: null } })
    const cleared = changesSince({ ...opened, tempo: 80 }, { tempo: undefined })
    expect(Object.keys(cleared)).toEqual(['tempo', 'previous'])
    expect(cleared.previous).toEqual({ tempo: 80 })
  })

  it('champs liés : un seul changé, tout le groupe part avec ses valeurs d’avant', () => {
    const meeting: { date: string; start: string; note: string; place?: string } = { date: '2027-01-04', start: '19:00', note: '' }
    const send = (next: Partial<typeof meeting>) => changesSince(meeting, { ...meeting, ...next }, [['date', 'start', 'place']])
    expect(send({ start: '20:00' })).toEqual({ date: '2027-01-04', start: '20:00', previous: { date: '2027-01-04', start: '19:00', place: null } })
    // Present even when empty: the store turns it into null.
    expect(Object.keys(send({ start: '20:00' }))).toContain('place')
    expect(send({ note: 'Mot' })).toEqual({ note: 'Mot', previous: { note: '' } })
    expect(send({})).toEqual({ previous: {} })
  })

  it('l’ordre des clés d’un objet n’est pas un changement, celui d’une liste oui', () => {
    const list = { criteria: { city: 'Lyon', age: { min: 1, max: 2 } }, tags: ['a', 'b'] }
    expect(changedFields(list, { criteria: { age: { max: 2, min: 1 }, city: 'Lyon' } })).toEqual({})
    expect(changedFields(list, { tags: ['b', 'a'] })).toEqual({ tags: ['b', 'a'] })
  })

  it('formulaire toujours affiché : suit ce que les autres enregistrent, sauf dans les champs en cours de saisie', () => {
    const page = { intro: 'a', schedule: 'b' }
    expect(startAgain(page, { ...page, schedule: 'moi' }, { intro: 'autre', schedule: 'autre' })).toEqual({ start: { intro: 'autre', schedule: 'b' }, waiting: ['schedule'] })
    // Just saved from this form.
    expect(startAgain(page, { ...page, schedule: 'moi' }, { intro: 'autre', schedule: 'moi' })).toEqual({ start: { intro: 'autre', schedule: 'moi' }, waiting: [] })
  })
})
