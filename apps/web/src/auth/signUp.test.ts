import { describe, expect, it } from 'vitest'
import { EMPTY_SIGN_UP, signUpErrors } from './signUp'

const DRAFT = { ...EMPTY_SIGN_UP, firstName: 'Léa', lastName: 'Martin', email: 'lea@exemple.fr', password: 'huit-car', confirm: 'huit-car' }

describe('demande de compte', () => {
  it('téléphone et message sont facultatifs', () => {
    expect(signUpErrors(DRAFT)).toEqual({})
  })

  it('dit ce qui manque, champ par champ', () => {
    expect(Object.keys(signUpErrors(EMPTY_SIGN_UP))).toEqual(['firstName', 'lastName', 'email', 'password'])
    expect(signUpErrors({ ...DRAFT, firstName: '  ' })).toEqual({ firstName: 'Le prénom est obligatoire.' })
  })

  it('refuse une adresse ou un numéro impossibles, un mot de passe court ou mal recopié', () => {
    expect(Object.keys(signUpErrors({ ...DRAFT, email: 'lea', phone: 'aucun', password: 'court', confirm: 'autre' }))).toEqual(['email', 'phone', 'password', 'confirm'])
  })
})
