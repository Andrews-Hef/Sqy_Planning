import type { CallHandler, ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'
import { lastValueFrom, of } from 'rxjs'
import type { Server, Socket } from 'socket.io'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CalendarController } from '../calendar/calendar.controller'
import { GroupsController } from '../groups/groups.controller'
import type { PrismaService } from '../prisma/prisma.service'
import { checkInAudience, messageAudience } from '../realtime/audience'
import { InvalidateInterceptor, RealtimeGateway } from '../realtime/realtime.gateway'

type Middleware = (socket: { handshake: { auth?: { token?: unknown } }; data: object }, next: (err?: Error) => void) => void

const jwt = new JwtService()

/** Opens a connection with this token, for an account at version 3; resolves to the refusal, or undefined when accepted. */
function connect(token?: unknown) {
  const findUnique = async ({ where }: { where: { id: string } }) => (where.id === 'u1' ? { tokenVersion: 3 } : null)
  vi.stubEnv('JWT_ACCESS_SECRET', 'acces')
  let middleware: Middleware = () => {}
  new RealtimeGateway(jwt, { user: { findUnique } } as unknown as PrismaService).afterInit({ use: (m: Middleware) => (middleware = m) } as unknown as Server)
  return new Promise<string | undefined>((resolve) => middleware({ handshake: { auth: { token } }, data: {} }, (err) => resolve(err?.message)))
}
afterEach(() => vi.unstubAllEnvs())

describe('connexion au temps réel', () => {
  it('accepte un jeton valide', async () => {
    expect(await connect(jwt.sign({ sub: 'u1', ver: 3 }, { secret: 'acces', expiresIn: '1m' }))).toBeUndefined()
  })

  it('refuse avant la connexion un jeton expiré, d’un autre secret ou absent', async () => {
    expect(await connect(jwt.sign({ sub: 'u1', ver: 3 }, { secret: 'acces', expiresIn: -1 }))).toBe('Session expirée')
    expect(await connect(jwt.sign({ sub: 'u1', ver: 3 }, { secret: 'autre' }))).toBe('Session expirée')
    expect(await connect()).toBe('Session expirée')
  })

  it('refuse un jeton encore valable d’une session coupée ou d’un compte retiré', async () => {
    expect(await connect(jwt.sign({ sub: 'u1', ver: 2 }, { secret: 'acces' }))).toBe('Session expirée')
    expect(await connect(jwt.sign({ sub: 'u2', ver: 3 }, { secret: 'acces' }))).toBe('Session expirée')
  })
})

describe('« Voir comme »', () => {
  it('n’ouvre aucune connexion, ni au nom de la personne ni à celui de l’administrateur', async () => {
    expect(await connect(jwt.sign({ viewed: 'u1', viewedVer: 3, by: 'u1', byVer: 3 }, { secret: 'acces' }))).toBe('Session expirée')
  })
})

/** A gateway with one open client per name; `u1` has two. `concerned`: what the database answers for an audience. */
async function clients(concerned: string[] = []) {
  vi.stubEnv('JWT_ACCESS_SECRET', 'acces')
  const told: string[] = []
  const cut: string[] = []
  /** Token version of each account, as in the database. */
  const versions = new Map([['u1', 0], ['u2', 0], ['u3', 0]])
  const findMany = vi.fn(async ({ where }: { where: { AND?: unknown } }) => (where.AND ? concerned.map((id) => ({ id })) : [...versions].map(([id, tokenVersion]) => ({ id, tokenVersion }))))
  const findUnique = async ({ where }: { where: { id: string } }) => ({ tokenVersion: versions.get(where.id) })
  let middleware: Middleware = () => {}
  const sockets = new Map(['u1', 'u1-bis', 'u2', 'u3'].map((id) => [id, { id, data: {}, emit: () => told.push(id), disconnect: () => cut.push(id) }]))
  const gateway = new RealtimeGateway(jwt, { user: { findMany, findUnique } } as unknown as PrismaService)
  gateway.server = { use: (m: Middleware) => (middleware = m), sockets: { sockets } } as unknown as Server
  gateway.afterInit(gateway.server)
  for (const socket of sockets.values()) {
    const token = jwt.sign({ sub: socket.id.split('-')[0], ver: 0 }, { secret: 'acces' })
    await new Promise<void>((resolve) => middleware(Object.assign(socket, { handshake: { auth: { token } } }), () => resolve()))
  }
  return { gateway, told, cut, versions, findMany }
}

describe('destinataires', () => {
  it('prévient tout le monde, sauf l’écran qui a écrit', async () => {
    const t = await clients()
    await t.gateway.invalidate('u2')
    expect(t.told).toEqual(['u1', 'u1-bis', 'u3'])
    expect(t.cut).toEqual([])
  })

  it('ne prévient que les comptes concernés, sur tous leurs écrans, sauf celui qui a écrit', async () => {
    const t = await clients(['u1', 'u2'])
    await t.gateway.invalidate('u2', {})
    expect(t.told).toEqual(['u1', 'u1-bis'])
  })

  it('prévient une dernière fois puis coupe les sessions qui ne valent plus rien', async () => {
    const t = await clients()
    t.versions.set('u1', 1)
    t.versions.delete('u3')
    await t.gateway.invalidate('u2')
    expect(t.told).toEqual(['u1', 'u1-bis', 'u3'])
    expect(t.cut).toEqual(['u1', 'u1-bis', 'u3'])
  })

  it('prévient tout le monde si les destinataires sont introuvables', async () => {
    const t = await clients()
    t.findMany.mockRejectedValue(new Error('base injoignable'))
    vi.spyOn(t.gateway['logger'], 'error').mockImplementation(() => {})
    await t.gateway.invalidate('u2', {})
    expect(t.told).toEqual(['u1', 'u1-bis', 'u3'])
    expect(t.cut).toEqual([])
  })

  describe('changement entre la lecture des données et l’ouverture de la connexion', () => {
    /** Someone whose page has just read its data, and whose connection opens when the test says so. */
    async function arriving(concerned: string[] = []) {
      const t = await clients(concerned)
      const late = { id: 'u4', data: { userId: 'u4', ver: 0 }, emit: vi.fn(), disconnect: vi.fn() }
      t.versions.set('u4', 0)
      const open = () => t.gateway.handleConnection(late as unknown as Socket)
      return { ...t, late, open }
    }

    it('est annoncé dès l’ouverture', async () => {
      const t = await arriving()
      t.gateway.reading('u4')
      await t.gateway.invalidate()
      t.open()
      expect(t.late.emit).toHaveBeenCalledExactlyOnceWith('invalidate')
    })

    it('même si personne d’autre n’est connecté', async () => {
      const t = await arriving()
      t.gateway.server.sockets.sockets.clear()
      t.gateway.reading('u4')
      await t.gateway.invalidate()
      t.open()
      expect(t.late.emit).toHaveBeenCalledTimes(1)
    })

    it('rien n’a changé, ou rien qui le concerne : pas de second chargement', async () => {
      const t = await arriving(['u1'])
      await t.gateway.invalidate()
      t.gateway.reading('u4')
      await t.gateway.invalidate(undefined, {})
      t.open()
      expect(t.late.emit).not.toHaveBeenCalled()
    })

    it('une connexion ouverte pendant la recherche des destinataires est prévenue', async () => {
      const t = await arriving()
      t.gateway.reading('u4')
      const telling = t.gateway.invalidate()
      t.open()
      t.gateway.server.sockets.sockets.set('u4', t.late as unknown as Socket)
      await telling
      expect(t.late.emit).toHaveBeenCalledTimes(1)
      expect(t.late.disconnect).not.toHaveBeenCalled()
    })

    it('est annoncé aussi quand les destinataires étaient introuvables', async () => {
      const t = await arriving()
      t.findMany.mockRejectedValue(new Error('base injoignable'))
      vi.spyOn(t.gateway['logger'], 'error').mockImplementation(() => {})
      t.gateway.reading('u4')
      await t.gateway.invalidate(undefined, {})
      t.open()
      expect(t.late.emit).toHaveBeenCalledTimes(1)
    })

    it('est oublié après une minute', async () => {
      vi.useFakeTimers()
      const t = await arriving()
      t.gateway.reading('u4')
      await t.gateway.invalidate()
      vi.advanceTimersByTime(60_001)
      t.open()
      expect(t.late.emit).not.toHaveBeenCalled()
      vi.useRealTimers()
    })
  })

  /** What the interceptor asks of the gateway after this route answered `result`. */
  async function after(controller: object, handler: string, result: unknown) {
    const gateway = { invalidate: vi.fn() }
    const ctx = {
      switchToHttp: () => ({ getRequest: () => ({ method: 'POST', url: '/api/x', headers: { 'x-socket-id': 's1' } }) }),
      getHandler: () => (controller as Record<string, unknown>)[handler],
    } as unknown as ExecutionContext
    await lastValueFrom(new InvalidateInterceptor(gateway as unknown as RealtimeGateway, new Reflector()).intercept(ctx, { handle: () => of(result) } as CallHandler))
    return gateway
  }

  it('un pointage et un message ne concernent pas toute l’église', async () => {
    const checkIn = { personId: 'p1' }
    expect((await after(CalendarController.prototype, 'checkIn', checkIn)).invalidate).toHaveBeenCalledWith('s1', checkInAudience(checkIn))
    const message = { groupId: 'g1' }
    expect((await after(GroupsController.prototype, 'send', message)).invalidate).toHaveBeenCalledWith('s1', messageAudience(message))
  })

  it('retient qui vient de lire ses données', async () => {
    const gateway = { invalidate: vi.fn(), reading: vi.fn() }
    const read = async (url: string) => {
      const ctx = { switchToHttp: () => ({ getRequest: () => ({ method: 'GET', url, headers: {}, user: { id: 'u1' } }) }) } as unknown as ExecutionContext
      await lastValueFrom(new InvalidateInterceptor(gateway as unknown as RealtimeGateway, new Reflector()).intercept(ctx, { handle: () => of({}) } as CallHandler))
    }
    await read('/api/stats')
    expect(gateway.reading).not.toHaveBeenCalled()
    await read('/api/bootstrap')
    expect(gateway.reading).toHaveBeenCalledExactlyOnceWith('u1')
    expect(gateway.invalidate).not.toHaveBeenCalled()
  })

  it('sans précision, tout le monde est prévenu', async () => {
    const gateway = await after(CalendarController.prototype, 'undoCheckIn', undefined)
    expect(gateway.invalidate).toHaveBeenCalledWith('s1', undefined)
  })
})
