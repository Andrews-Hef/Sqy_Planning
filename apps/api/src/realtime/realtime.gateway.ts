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

  /** Refused before « connect », so the client knows it must renew its token first. */
  afterInit(server: Server) {
    server.use((socket: Socket, next) => {
      this.jwt.verifyAsync<TokenPayload>(String(socket.handshake.auth?.token), { secret: process.env.JWT_ACCESS_SECRET }).then(
        ({ sub }) => {
          socket.data.userId = sub
          next()
        },
        () => next(new Error('Session expirée')),
      )
    })
  }

  /** Notify every client except the one that made the change. */
  invalidate(originSocketId?: string) {
    if (!this.server) return
    const target = originSocketId ? this.server.except(originSocketId) : this.server
    target.emit(INVALIDATE)
    this.logger.debug(`invalidate (origine ${originSocketId ?? 'inconnue'})`)
  }

  /** Notify the open clients of these accounts only. Their rights are read now, not when they connected. Never rejects. */
  async invalidateFor(audience: Prisma.UserWhereInput, originSocketId?: string) {
    if (!this.server) return
    try {
      const users = await this.prisma.user.findMany({ where: audience, select: { id: true } })
      const ids = new Set(users.map((u) => u.id))
      for (const socket of this.server.sockets.sockets.values()) {
        if (socket.id !== originSocketId && ids.has(socket.data.userId)) socket.emit(INVALIDATE)
      }
    } catch (err) {
      this.logger.error(`Destinataires introuvables, tout le monde est prévenu : ${(err as Error).message}`)
      this.invalidate(originSocketId)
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
        if (audience) void this.gateway.invalidateFor(audience(result), origin)
        else this.gateway.invalidate(origin)
      }),
    )
  }
}

@Module({
  providers: [RealtimeGateway, { provide: APP_INTERCEPTOR, useClass: InvalidateInterceptor }],
})
export class RealtimeModule {}
