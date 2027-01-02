import { Injectable, Logger, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common'
import type { Request } from 'express'
import { tap, type Observable } from 'rxjs'
import type { AuthUser } from '@rassemble/shared'
import { logSafe } from '../common/log-safe'
import { isReplay } from '../common/once'
import { PrismaService } from '../prisma/prisma.service'
import { journalLine, routeOf, type Route } from './routes'

/**
 * Writes the journal: one line after each successful write. Only « Voir comme » writes its own, before it starts.
 * The answer does not wait for it, and a failure only shows in the server logs.
 */
@Injectable()
export class JournalInterceptor implements NestInterceptor {
  private readonly logger = new Logger(JournalInterceptor.name)

  constructor(private readonly prisma: PrismaService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (ctx.getType() !== 'http') return next.handle()
    const route = routeOf(ctx.getClass(), ctx.getHandler())
    if (!route) return next.handle()
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>()
    return next.handle().pipe(tap((result) => void (isReplay(result) || this.record(route, req, result))))
  }

  /** Never rejects. */
  private async record(route: Route, req: Request & { user?: AuthUser }, result: unknown) {
    try {
      const line = journalLine(route, { params: req.params as Record<string, string>, body: req.body, result, user: req.user })
      if (line) await this.prisma.journalEntry.create({ data: line })
    } catch (err) {
      // The declared address, not the real one: it may hold a token.
      this.logger.error(`Écriture du journal impossible (${route.method} ${route.path}) : ${String(logSafe(err))}`)
    }
  }
}
