import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'
import type { AuthUser, Role } from '@rassemble/shared'
import { IS_PUBLIC, ROLES } from './decorators'

export interface AccessPayload {
  sub: string
  email: string
  role: Role
  personId: string
}

/** Global guard: every route needs a valid access token unless marked @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])
    if (isPublic) return true

    const req = ctx.switchToHttp().getRequest()
    const [scheme, token] = (req.headers.authorization ?? '').split(' ')
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException('Authentification requise')
    try {
      const payload = await this.jwt.verifyAsync<AccessPayload>(token, { secret: process.env.JWT_ACCESS_SECRET })
      req.user = { id: payload.sub, email: payload.email, role: payload.role, personId: payload.personId } satisfies AuthUser
      return true
    } catch {
      throw new UnauthorizedException('Session expirée')
    }
  }
}

/** Global guard: enforces @Roles(...) when present. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext) {
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, [ctx.getHandler(), ctx.getClass()])
    if (!roles?.length) return true
    const user: AuthUser | undefined = ctx.switchToHttp().getRequest().user
    if (!user || !roles.includes(user.role)) throw new ForbiddenException('Accès réservé aux administrateurs')
    return true
  }
}
