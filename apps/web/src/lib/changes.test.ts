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

  it('formulaire toujours affiché : suit ce que les autres enregistrent, sauf dans les champs en cours de saisie', () => {
    const page = { intro: 'a', schedule: 'b' }
    expect(startAgain(page, { ...page, schedule: 'moi' }, { intro: 'autre', schedule: 'autre' })).toEqual({ start: { intro: 'autre', schedule: 'b' }, waiting: ['schedule'] })
    // Just saved from this form.
    expect(startAgain(page, { ...page, schedule: 'moi' }, { intro: 'autre', schedule: 'moi' })).toEqual({ start: { intro: 'autre', schedule: 'moi' }, waiting: [] })
  })
})
