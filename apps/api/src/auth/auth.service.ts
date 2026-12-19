import { Injectable, UnauthorizedException } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import type { AuthResponse, AuthUser } from '@rassemble/shared'
import * as argon2 from 'argon2'
import { PrismaService } from '../prisma/prisma.service'
import type { AccessPayload } from './guards'

const INVALID = 'E-mail ou mot de passe incorrect'

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async login(email: string, password: string): Promise<AuthResponse> {
    const user = await this.prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } })
    // Same error whether the e-mail exists or not.
    if (!user || !(await argon2.verify(user.passwordHash, password))) throw new UnauthorizedException(INVALID)
    return this.issue({ id: user.id, email: user.email, role: user.role, personId: user.personId })
  }

  async refresh(refreshToken: string): Promise<AuthResponse> {
    let sub: string
    try {
      ;({ sub } = await this.jwt.verifyAsync<{ sub: string }>(refreshToken, { secret: process.env.JWT_REFRESH_SECRET }))
    } catch {
      throw new UnauthorizedException('Session expirée, reconnectez-vous')
    }
    // Reload the user so role changes or deletions take effect.
    const user = await this.prisma.user.findUnique({ where: { id: sub } })
    if (!user) throw new UnauthorizedException('Compte introuvable')
    return this.issue({ id: user.id, email: user.email, role: user.role, personId: user.personId })
  }

  private async issue(user: AuthUser): Promise<AuthResponse> {
    const payload: AccessPayload = { sub: user.id, email: user.email, role: user.role, personId: user.personId }
    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(payload, { secret: process.env.JWT_ACCESS_SECRET, expiresIn: (process.env.JWT_ACCESS_TTL ?? '15m') as never }),
      this.jwt.signAsync({ sub: user.id }, { secret: process.env.JWT_REFRESH_SECRET, expiresIn: (process.env.JWT_REFRESH_TTL ?? '30d') as never }),
    ])
    return { accessToken, refreshToken, user }
  }
}
