import { describe, expect, it } from 'vitest'
import { birthdateError, phoneError } from './personChecks'
import { searchPeople } from './peopleSearch'

describe('fiche', () => {
  it('refuse une naissance dans le futur, sauf déjà enregistrée', () => {
    expect(birthdateError('2027-01-03', '2027-01-02')).toContain('futur')
    expect(birthdateError('2027-01-02', '2027-01-02')).toBeUndefined()
    expect(birthdateError('', '2027-01-02')).toBeUndefined()
    expect(birthdateError('2090-01-01', '2027-01-02', '2090-01-01')).toBeUndefined()
  })
  it('refuse un téléphone sans aucun chiffre, sauf déjà enregistré', () => {
    expect(phoneError('à demander')).toContain('chiffre')
    for (const ok of ['', ' ', '06 00 00 00 13', '+33 (0)6 00 00 00 13']) expect(phoneError(ok)).toBeUndefined()
    expect(phoneError('à demander', 'à demander')).toBeUndefined()
  })
})

describe('recherche d’une fiche', () => {
  const ana = { firstName: 'Ana', lastName: 'Né', email: 'ana@exemple.fr', phone: '+33 6 00 00 00 13', city: 'Lyon' }
  const bob = { firstName: 'Bob', lastName: 'Dix', email: '', phone: '07.00.00.00.24', city: 'Trappes' }
  const found = (q: string) => searchPeople([ana, bob], q).map((p) => p.firstName)
  it('trouve un téléphone quelle que soit son écriture', () => {
    for (const q of ['0600000013', '06 00 00', '+33 6 00', '0033600000013', '+33 (0)6 00 00 00 13']) expect(found(q), q).toEqual(['Ana'])
    expect(found('07000000 24')).toEqual(['Bob'])
  })
  it('garde la recherche par nom, ville ou e-mail', () => {
    expect(found('ne')).toEqual(['Ana'])
    expect(found('trappes')).toEqual(['Bob'])
    expect(found(' ')).toEqual(['Ana', 'Bob'])
    expect(found('zoé')).toEqual([])
  })
})
