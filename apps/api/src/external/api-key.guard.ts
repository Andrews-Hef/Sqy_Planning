import { applyDecorators, type CanActivate, type ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException, UseGuards } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { ThrottlerGuard } from '@nestjs/throttler'
import type { ExternalContent } from '@rassemble/shared'
import { Public } from '../auth/decorators'
import { PrismaService } from '../prisma/prisma.service'
import { isExpired, keyHashIn, unrecordedUse } from './rules'

/** One message for every refusal: never tells an unknown key from a removed or an expired one. */
const REFUSED = 'Clé d’accès refusée.'

export const EXTERNAL_CONTENT = 'externalContent'

/**
 * Lets in an access key that opens this content, read again at each request: removing it takes effect at once.
 * Every other route keeps JwtAuthGuard, which refuses a key as it refuses any text that is not a session.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext) {
    const keyHash = keyHashIn(ctx.switchToHttp().getRequest().headers.authorization)
    const key = keyHash ? await this.prisma.apiKey.findUnique({ where: { keyHash }, select: { id: true, contents: true, endDate: true } }) : null
    if (!key || isExpired(key.endDate)) throw new UnauthorizedException(REFUSED)
    const content = this.reflector.get<ExternalContent | undefined>(EXTERNAL_CONTENT, ctx.getHandler())
    if (!content || !key.contents.includes(content)) throw new ForbiddenException('Cette clé n’ouvre pas ce contenu.')
    const now = new Date()
    await this.prisma.apiKey.updateMany({ where: { id: key.id, ...unrecordedUse(now) }, data: { lastUsedAt: now } })
    return true
  }
}

/** A route for other tools: an access key instead of an account. Limited by address before the key is looked up. */
export const ForKeys = (content: ExternalContent) => applyDecorators(Public(), SetMetadata(EXTERNAL_CONTENT, content), UseGuards(ThrottlerGuard, ApiKeyGuard))
