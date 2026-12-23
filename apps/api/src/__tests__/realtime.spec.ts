import type { CallHandler, ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'
import { lastValueFrom, of } from 'rxjs'
import type { Server } from 'socket.io'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CalendarController } from '../calendar/calendar.controller'
import { GroupsController } from '../groups/groups.controller'
import type { PrismaService } from '../prisma/prisma.service'
import { checkInAudience, messageAudience } from '../realtime/audience'
import { InvalidateInterceptor, RealtimeGateway } from '../realtime/realtime.gateway'

type Middleware = (socket: { handshake: { auth?: { token?: unknown } }; data: { userId?: string } }, next: (err?: Error) => void) => void

const jwt = new JwtService()

/** Opens a connection with this token; resolves to the refusal, or undefined when accepted. */
function connect(token?: unknown) {
  vi.stubEnv('JWT_ACCESS_SECRET', 'acces')
  let middleware: Middleware = () => {}
  new RealtimeGateway(jwt, {} as PrismaService).afterInit({ use: (m: Middleware) => (middleware = m) } as unknown as Server)
  return new Promise<string | undefined>((resolve) => middleware({ handshake: { auth: { token } }, data: {} }, (err) => resolve(err?.message)))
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

/** A gateway with one open client per name; `u1` has two. `findMany` gives the accounts concerned. */
function clients(findMany: () => Promise<{ id: string }[]>) {
  const told: string[] = []
  let middleware: Middleware = () => {}
  const sockets = new Map(['u1', 'u1-bis', 'u2', 'u3'].map((id) => [id, { id, data: {} as { userId?: string }, emit: () => told.push(id) }]))
  const all = (except?: string) => ({ emit: () => told.push(...[...sockets.keys()].filter((id) => id !== except)) })
  const server = { use: (m: Middleware) => (middleware = m), sockets: { sockets }, except: all, ...all() } as unknown as Server
  const gateway = new RealtimeGateway(jwt, { user: { findMany } } as unknown as PrismaService)
  gateway.server = server
  gateway.afterInit(server)
  vi.stubEnv('JWT_ACCESS_SECRET', 'acces')
  const ready = Promise.all([...sockets.values()].map((socket) => {
    const token = jwt.sign({ sub: socket.id.split('-')[0] }, { secret: 'acces' })
    return new Promise<void>((resolve) => middleware({ handshake: { auth: { token } }, data: socket.data }, () => resolve()))
  }))
  return { gateway, told, ready }
}

describe('destinataires', () => {
  it('ne prévient que les comptes concernés, sur tous leurs écrans, sauf celui qui a écrit', async () => {
    const t = clients(async () => [{ id: 'u1' }, { id: 'u2' }])
    await t.ready
    await t.gateway.invalidateFor({}, 'u2')
    expect(t.told).toEqual(['u1', 'u1-bis'])
  })

  it('prévient tout le monde si les destinataires sont introuvables', async () => {
    const t = clients(() => Promise.reject(new Error('base injoignable')))
    await t.ready
    vi.spyOn(t.gateway['logger'], 'error').mockImplementation(() => {})
    await t.gateway.invalidateFor({}, 'u2')
    expect(t.told).toEqual(['u1', 'u1-bis', 'u3'])
  })

  /** What the interceptor asks of the gateway after this route answered `result`. */
  async function after(controller: object, handler: string, result: unknown) {
    const gateway = { invalidate: vi.fn(), invalidateFor: vi.fn() }
    const ctx = {
      switchToHttp: () => ({ getRequest: () => ({ method: 'POST', url: '/api/x', headers: { 'x-socket-id': 's1' } }) }),
      getHandler: () => (controller as Record<string, unknown>)[handler],
    } as unknown as ExecutionContext
    await lastValueFrom(new InvalidateInterceptor(gateway as unknown as RealtimeGateway, new Reflector()).intercept(ctx, { handle: () => of(result) } as CallHandler))
    return gateway
  }

  it('un pointage et un message ne concernent pas toute l’église', async () => {
    const checkIn = { personId: 'p1' }
    expect((await after(CalendarController.prototype, 'checkIn', checkIn)).invalidateFor).toHaveBeenCalledWith(checkInAudience(checkIn), 's1')
    const message = { groupId: 'g1' }
    expect((await after(GroupsController.prototype, 'send', message)).invalidateFor).toHaveBeenCalledWith(messageAudience(message), 's1')
  })

  it('sans précision, tout le monde est prévenu', async () => {
    const gateway = await after(CalendarController.prototype, 'undoCheckIn', undefined)
    expect(gateway.invalidate).toHaveBeenCalledWith('s1')
    expect(gateway.invalidateFor).not.toHaveBeenCalled()
  })
})
