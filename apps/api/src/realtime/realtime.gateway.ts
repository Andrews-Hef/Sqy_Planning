import { Injectable, Logger, Module, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common'
import { APP_INTERCEPTOR, Reflector } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'
import { WebSocketGateway, WebSocketServer, type OnGatewayConnection, type OnGatewayInit } from '@nestjs/websockets'
import type { RealtimeEvent } from '@rassemble/shared'
import { tap, type Observable } from 'rxjs'
import type { Server, Socket } from 'socket.io'
import { readSession } from '../auth/session'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { AUDIENCE, type Audience } from './audience'

const INVALIDATE: RealtimeEvent = 'invalidate'

/** Longest time expected between the reading of a page's data and the opening of its connection. */
const ARRIVAL_MS = 60_000

/** What a connection keeps of the token that opened it. */
type SocketSession = { userId: string; ver: number }

/**
 * Socket.IO channel. After any successful write the server sends an empty
 * "invalidate" event; clients reload what they are allowed to see. No data
 * travels on the socket, so it can't leak anything past the REST permissions.
 * Everyone is told, unless the route says whom it concerns (audience.ts).
 */
@WebSocketGateway({ path: '/socket.io', cors: process.env.CORS_ORIGIN ? { origin: process.env.CORS_ORIGIN.split(',') } : undefined })
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly logger = new Logger(RealtimeGateway.name)

  /** Accounts that have just read their data: when, and the last change that concerned them since. */
  private readonly arrivals = new Map<string, { readAt: number; changedAt?: number }>()

  @WebSocketServer()
  server: Server

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  /** Refused before « connect », so the client knows it must renew its token first. Same rule as JwtAuthGuard: a token of a session cut since is worth nothing. « Voir comme » has no live connection. */
  afterInit(server: Server) {
    server.use((socket: Socket, next) => {
      this.open(socket).then(
        () => next(),
        () => next(new Error('Session expirée')),
      )
    })
  }

  /** This account reads its data. Its page opens its connection only afterwards: a change made in between is kept for it. */
  reading(userId: string) {
    this.arrivals.set(userId, { ...this.arrivals.get(userId), readAt: Date.now() })
  }

  /** Only when something has changed: otherwise every page would load its data twice when it opens. */
  handleConnection(socket: Socket) {
    const changedAt = this.arrivals.get((socket.data as SocketSession).userId)?.changedAt
    if (changedAt && Date.now() - changedAt < ARRIVAL_MS) socket.emit(INVALIDATE)
  }

  private keepForArrivals(concerned?: Set<string>) {
    for (const [userId, arrival] of this.arrivals) if (!concerned || concerned.has(userId)) arrival.changedAt = Date.now()
  }

  private async open(socket: Socket) {
    const { sub, ver } = await readSession(this.jwt, String(socket.handshake.auth?.token), process.env.JWT_ACCESS_SECRET)
    const user = await this.prisma.user.findUnique({ where: { id: sub }, select: { tokenVersion: true } })
    if (user?.tokenVersion !== ver) throw new Error('Session coupée')
    socket.data = { userId: sub, ver } satisfies SocketSession
  }

  /**
   * Notify the open clients, except the one that made the change: all of them, or those of the accounts of
   * `audience`. Accounts are read now, not when they connected: whoever lost their access, changed role or
   * password since is told one last time, then disconnected. Never rejects.
   */
  async invalidate(originSocketId?: string, audience?: Prisma.UserWhereInput) {
    if (!this.server) return
    const opened = () => [...this.server.sockets.sockets.values()]
    for (const [userId, { readAt }] of this.arrivals) if (Date.now() - readAt >= ARRIVAL_MS) this.arrivals.delete(userId)
    const asked = new Set([...opened().map((s) => (s.data as SocketSession).userId), ...this.arrivals.keys()])
    if (!asked.size) return
    try {
      const open = { id: { in: [...asked] } }
      const accounts = await this.prisma.user.findMany({ where: open, select: { id: true, tokenVersion: true } })
      const versions = new Map(accounts.map((u) => [u.id, u.tokenVersion]))
      const concerned = audience && new Set((await this.prisma.user.findMany({ where: { AND: [open, audience] }, select: { id: true } })).map((u) => u.id))
      this.keepForArrivals(concerned)
      // Read again: some have opened during these queries.
      for (const socket of opened()) {
        const { userId, ver } = socket.data as SocketSession
        if (!asked.has(userId)) continue
        const ended = versions.get(userId) !== ver
        if (ended || (socket.id !== originSocketId && (!concerned || concerned.has(userId)))) socket.emit(INVALIDATE)
        if (ended) socket.disconnect(true)
      }
    } catch (err) {
      this.logger.error(`Destinataires introuvables, tout le monde est prévenu : ${(err as Error).name}`)
      this.keepForArrivals()
      for (const socket of opened()) if (socket.id !== originSocketId) socket.emit(INVALIDATE)
    }
  }
}

/** Tells the clients after every successful non-GET request. The answer does not wait for it. */
@Injectable()
export class InvalidateInterceptor implements NestInterceptor {
  constructor(
    private readonly gateway: RealtimeGateway,
    private readonly reflector: Reflector,
  ) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest()
    const isWrite = req && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)
    const isAuth = req?.url?.startsWith('/api/auth')
    // Not for a super-admin who looks through this account: nothing is kept in its name.
    if (req?.method === 'GET' && req.url === '/api/bootstrap' && !req.user.viewedBy) this.gateway.reading(req.user.id)
    return next.handle().pipe(
      tap((result) => {
        if (!isWrite || isAuth) return
        const origin = req.headers['x-socket-id']
        const audience = this.reflector.get<Audience | undefined>(AUDIENCE, ctx.getHandler())
        void this.gateway.invalidate(origin, audience?.(result))
      }),
    )
  }
}

@Module({
  providers: [RealtimeGateway, { provide: APP_INTERCEPTOR, useClass: InvalidateInterceptor }],
})
export class RealtimeModule {}
