import { describe, expect, it } from 'vitest'
import { periodError } from './period'

describe('periodError', () => {
  it('accepte une période d’un seul jour, refuse une période vide, invalide ou inversée', () => {
    expect(periodError({ from: '2026-01-04', to: '2026-01-04' })).toBeUndefined()
    expect(periodError({ from: '', to: '2026-01-04' })).toMatch('Choisissez')
    expect(periodError({ from: '2026-01-04', to: '2026-13-45' })).toMatch('Choisissez')
    expect(periodError({ from: '2026-01-05', to: '2026-01-04' })).toMatch('avant')
  })
})
