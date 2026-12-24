import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkEnv } from '../common/env'

const secret = (letter: string) => letter.repeat(40)

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('DATABASE_URL', 'postgresql://localhost/essai')
  vi.stubEnv('JWT_ACCESS_SECRET', secret('a'))
  vi.stubEnv('JWT_REFRESH_SECRET', secret('b'))
})
afterEach(() => void vi.unstubAllEnvs())

describe('réglages au démarrage', () => {
  it('accepte deux secrets longs et différents', () => {
    expect(checkEnv).not.toThrow()
  })

  it('refuse un secret absent', () => {
    vi.stubEnv('JWT_REFRESH_SECRET', '')
    expect(checkEnv).toThrow('manquantes : JWT_REFRESH_SECRET')
  })

  it.each(['court', `change-me-${secret('a')}`])('refuse en production le secret « %s »', (value) => {
    vi.stubEnv('JWT_ACCESS_SECRET', value)
    expect(checkEnv).toThrow('JWT_ACCESS_SECRET doit être un secret aléatoire')
  })

  it('refuse en production le même secret pour les deux jetons', () => {
    vi.stubEnv('JWT_REFRESH_SECRET', secret('a'))
    expect(checkEnv).toThrow('deux secrets différents')
  })
})
