import { describe, expect, it } from 'vitest'
import { checkFiche } from '../people/checks'

describe('fiche : naissance et téléphone', () => {
  it('refuse une naissance future et un téléphone sans chiffre', () => {
    expect(() => checkFiche({ birthdate: '2999-01-01' })).toThrow('futur')
    expect(() => checkFiche({ phone: 'à demander' })).toThrow('chiffre')
  })
  it('accepte les valeurs normales, vides ou absentes', () => {
    for (const sent of [{}, { birthdate: null, phone: '' }, { birthdate: '1990-05-01', phone: '06 00 00 00 13' }]) expect(() => checkFiche(sent)).not.toThrow()
  })
  it('accepte une ancienne valeur renvoyée telle quelle', () => {
    const saved = { birthdate: new Date('2999-01-01'), phone: 'à demander' }
    expect(() => checkFiche({ birthdate: '2999-01-01', phone: 'à demander' }, saved)).not.toThrow()
    expect(() => checkFiche({ birthdate: '2999-01-02' }, saved)).toThrow('futur')
  })
})
