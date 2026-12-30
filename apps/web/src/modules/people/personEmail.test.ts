import { describe, expect, it } from 'vitest'
import { emailError } from './personEmail'

describe('adresse e-mail d’une fiche', () => {
  it('vide ou valide : acceptée ; sinon un message', () => {
    for (const email of ['', '  ', 'ana@exemple.fr', ' ana@exemple.fr ']) expect(emailError(email)).toBeUndefined()
    for (const email of ['ana', 'ana@', 'ana@exemple', 'ana exemple@exemple.fr']) expect(emailError(email)).toContain('invalide')
  })
  it('ancienne adresse invalide laissée telle quelle : acceptée, une autre non', () => {
    expect(emailError('ana@', 'ana@')).toBeUndefined()
    expect(emailError('ana@x', 'ana@')).toContain('invalide')
  })
})
