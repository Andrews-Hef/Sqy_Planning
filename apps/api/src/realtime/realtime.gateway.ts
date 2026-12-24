import { Injectable, Logger, Module, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common'
import { APP_INTERCEPTOR, Reflector } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'
import { WebSocketGateway, WebSocketServer, type OnGatewayInit } from '@nestjs/websockets'
import type { RealtimeEvent } from '@rassemble/shared'
import { tap, type Observable } from 'rxjs'
import type { Server, Socket } from 'socket.io'
import type { TokenPayload } from '../auth/guards'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { AUDIENCE, type Audience } from './audience'

const INVALIDATE: RealtimeEvent = 'invalidate'

/** What a connection keeps of the token that opened it. */
type SocketSession = { userId: string; ver: number }

/**
 * Socket.IO channel. After any successful write the server sends an empty
 * "invalidate" event; clients reload what they are allowed to see. No data
 * travels on the socket, so it can't leak anything past the REST permissions.
 * Everyone is told, unless the route says whom it concerns (audience.ts).
 */
@WebSocketGateway({ path: '/socket.io', cors: process.env.CORS_ORIGIN ? { origin: process.env.CORS_ORIGIN.split(',') } : undefined })
export class RealtimeGateway implements OnGatewayInit {
  private readonly logger = new Logger(RealtimeGateway.name)

  @WebSocketServer()
  server: Server

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  /** Refused before « connect », so the client knows it must renew its token first. Same rule as JwtAuthGuard: a token of a session cut since is worth nothing. */
  afterInit(server: Server) {
    server.use((socket: Socket, next) => {
      this.open(socket).then(
        () => next(),
        () => next(new Error('Session expirée')),
      )
    })
  }

  private async open(socket: Socket) {
    const { sub, ver } = await this.jwt.verifyAsync<TokenPayload>(String(socket.handshake.auth?.token), { secret: process.env.JWT_ACCESS_SECRET })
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
    const sockets = [...this.server.sockets.sockets.values()]
    if (!sockets.length) return
    try {
      const open = { id: { in: [...new Set(sockets.map((s) => (s.data as SocketSession).userId))] } }
      const accounts = await this.prisma.user.findMany({ where: open, select: { id: true, tokenVersion: true } })
      const versions = new Map(accounts.map((u) => [u.id, u.tokenVersion]))
      const concerned = audience && new Set((await this.prisma.user.findMany({ where: { AND: [open, audience] }, select: { id: true } })).map((u) => u.id))
      for (const socket of sockets) {
        const { userId, ver } = socket.data as SocketSession
        const ended = versions.get(userId) !== ver
        if (ended || (socket.id !== originSocketId && (!concerned || concerned.has(userId)))) socket.emit(INVALIDATE)
        if (ended) socket.disconnect(true)
      }
    } catch (err) {
      this.logger.error(`Destinataires introuvables, tout le monde est prévenu : ${(err as Error).name}`)
      for (const socket of sockets) if (socket.id !== originSocketId) socket.emit(INVALIDATE)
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
