import { describe, expect, it } from 'vitest'
import { nextScroll } from './pageScroll'

describe('nextScroll', () => {
  it('une nouvelle page s’ouvre en haut, même après une redirection', () => {
    expect(nextScroll({ type: 'PUSH', samePage: false })).toBe(0)
    expect(nextScroll({ type: 'REPLACE', samePage: false })).toBe(0)
  })

  it('un filtre ou une semaine dans l’adresse ne fait pas bouger la page', () => {
    expect(nextScroll({ type: 'PUSH', samePage: true })).toBeUndefined()
    expect(nextScroll({ type: 'REPLACE', samePage: true })).toBeUndefined()
  })

  it('le retour arrière retrouve la position quittée', () => {
    expect(nextScroll({ type: 'POP', samePage: false, saved: 640 })).toBe(640)
    expect(nextScroll({ type: 'POP', samePage: true, saved: 640 })).toBe(640)
    expect(nextScroll({ type: 'POP', samePage: false })).toBe(0)
  })
})
