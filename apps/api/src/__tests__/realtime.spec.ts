import { JwtService } from '@nestjs/jwt'
import type { Server } from 'socket.io'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RealtimeGateway } from '../realtime/realtime.gateway'

type Middleware = (socket: { handshake: { auth?: { token?: unknown } } }, next: (err?: Error) => void) => void

const jwt = new JwtService()

/** Opens a connection with this token; resolves to the refusal, or undefined when accepted. */
function connect(token?: unknown) {
  vi.stubEnv('JWT_ACCESS_SECRET', 'acces')
  let middleware: Middleware = () => {}
  new RealtimeGateway(jwt).afterInit({ use: (m: Middleware) => (middleware = m) } as unknown as Server)
  return new Promise<string | undefined>((resolve) => middleware({ handshake: { auth: { token } } }, (err) => resolve(err?.message)))
}
afterEach(() => vi.unstubAllEnvs())

describe('connexion au temps réel', () => {
  it('accepte un jeton valide', async () => {
    expect(await connect(jwt.sign({ sub: 'u1' }, { secret: 'acces', expiresIn: '1m' }))).toBeUndefined()
  })

  it('refuse avant la connexion un jeton expiré, d’un autre secret ou absent', async () => {
    expect(await connect(jwt.sign({ sub: 'u1' }, { secret: 'acces', expiresIn: -1 }))).toBe('Session expirée')
    expect(await connect(jwt.sign({ sub: 'u1' }, { secret: 'autre' }))).toBe('Session expirée')
    expect(await connect()).toBe('Session expirée')
  })
})
