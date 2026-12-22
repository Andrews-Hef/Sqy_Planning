import { Injectable, Logger, Module, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common'
import { APP_INTERCEPTOR } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'
import { WebSocketGateway, WebSocketServer, type OnGatewayInit } from '@nestjs/websockets'
import type { RealtimeEvent } from '@rassemble/shared'
import { tap, type Observable } from 'rxjs'
import type { Server, Socket } from 'socket.io'

const INVALIDATE: RealtimeEvent = 'invalidate'

/**
 * Socket.IO channel. After any successful write the server sends an empty
 * "invalidate" event; clients reload what they are allowed to see. No data
 * travels on the socket, so it can't leak anything past the REST permissions.
 */
@WebSocketGateway({ path: '/socket.io', cors: process.env.CORS_ORIGIN ? { origin: process.env.CORS_ORIGIN.split(',') } : undefined })
export class RealtimeGateway implements OnGatewayInit {
  private readonly logger = new Logger(RealtimeGateway.name)

  @WebSocketServer()
  server: Server

  constructor(private readonly jwt: JwtService) {}

  /** Refused before « connect », so the client knows it must renew its token first. */
  afterInit(server: Server) {
    server.use((socket: Socket, next) => {
      this.jwt.verifyAsync(String(socket.handshake.auth?.token), { secret: process.env.JWT_ACCESS_SECRET }).then(
        () => next(),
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
}

/** Calls RealtimeGateway.invalidate after every successful non-GET request. */
@Injectable()
export class InvalidateInterceptor implements NestInterceptor {
  constructor(private readonly gateway: RealtimeGateway) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest()
    const isWrite = req && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)
    const isAuth = req?.url?.startsWith('/api/auth')
    return next.handle().pipe(
      tap(() => {
        if (isWrite && !isAuth) this.gateway.invalidate(req.headers['x-socket-id'])
      }),
    )
  }
}

@Module({
  providers: [RealtimeGateway, { provide: APP_INTERCEPTOR, useClass: InvalidateInterceptor }],
})
export class RealtimeModule {}
