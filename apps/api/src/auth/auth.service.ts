import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import type { AuthResponse, InvitationInfo } from '@rassemble/shared'
import { PrismaService } from '../prisma/prisma.service'
import { findSessionUser, SESSION_SELECT, toAuthUser, type TokenPayload } from './guards'
import { hashPassword, verifyPassword } from './passwords'
import { hashToken, passwordColumns } from './tokens'

const INVALID = 'E-mail ou mot de passe incorrect'
const WAITING = 'Votre demande de compte attend encore la validation d’un responsable. Vous pourrez vous connecter dès qu’elle sera acceptée.'
const LINK_INVALID = 'Ce lien n’est plus valide. Si vous venez de choisir votre mot de passe, connectez-vous avec lui. Sinon, demandez un nouveau lien à un administrateur.'

/** How precise the last visit of an open session is. */
const SEEN_EVERY_MS = 30 * 24 * 3600_000

@Injectable()
export class AuthService {
  /** Verified against when the e-mail is unknown, so both cases take the same time. */
  private readonly dummyHash = hashPassword('rassemble-dummy-password')

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async login(email: string, password: string): Promise<AuthResponse> {
    const address = email.trim().toLowerCase()
    const user = await this.prisma.$transaction(
      (tx) => tx.user.findUnique({ where: { email: address }, select: { ...SESSION_SELECT, passwordHash: true } }),
      { isolationLevel: 'RepeatableRead' },
    )
    const ok = await verifyPassword(user?.passwordHash ?? (await this.dummyHash), password)
    // Same error whether the e-mail exists, the invitation is pending or the password is wrong.
    if (!user?.passwordHash || !ok) throw new UnauthorizedException((await this.isWaiting(address, password)) ? WAITING : INVALID)
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
    return this.issue(user)
  }

  /**
   * Only whoever chose the password of a request learns that it is waiting. Asked after every refusal, even when the
   * address has an account: otherwise, asking for an account in someone's name would tell whether they have one.
   */
  private async isWaiting(email: string, password: string) {
    const request = await this.prisma.accountRequest.findUnique({ where: { email }, select: { passwordHash: true } })
    const ok = await verifyPassword(request?.passwordHash ?? (await this.dummyHash), password)
    return !!request && ok
  }

  async refresh(refreshToken: string): Promise<AuthResponse> {
    let payload: TokenPayload
    try {
      payload = await this.jwt.verifyAsync<TokenPayload>(refreshToken, { secret: process.env.JWT_REFRESH_SECRET })
    } catch {
      throw new UnauthorizedException('Session expirée, reconnectez-vous')
    }
    // Reload the user so role changes, removals and password changes take effect.
    const user = await findSessionUser(this.prisma, payload.sub)
    if (!user || user.tokenVersion !== payload.ver) throw new UnauthorizedException('Session expirée, reconnectez-vous')
    // A session lasts as long as it is used: without this, someone there every week would look away for years (people/inactive.ts).
    await this.prisma.user.updateMany({ where: { id: user.id, lastLoginAt: { lt: new Date(Date.now() - SEEN_EVERY_MS) } }, data: { lastLoginAt: new Date() } })
    return this.issue(user)
  }

  /** Change one's own password; other sessions are signed out and a pending link is cancelled. */
  async changePassword(userId: string, current: string, next: string): Promise<AuthResponse> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } })
    if (!user?.passwordHash || !(await verifyPassword(user.passwordHash, current))) throw new BadRequestException('Mot de passe actuel incorrect')
    if (current === next) throw new BadRequestException('Le nouveau mot de passe doit être différent de l’actuel')
    const updated = await this.prisma.user.update({ where: { id: userId }, data: await passwordColumns(next), select: SESSION_SELECT })
    return this.issue(updated)
  }

  // ── Invitation / reset links ──

  private async findByLink(token: string) {
    const user = await this.prisma.user.findUnique({ where: { inviteTokenHash: hashToken(token) }, include: { person: true } })
    if (!user || !user.inviteExpiresAt || user.inviteExpiresAt < new Date()) throw new NotFoundException(LINK_INVALID)
    return user
  }

  async linkInfo(token: string): Promise<InvitationInfo> {
    const user = await this.findByLink(token)
    return { email: user.email, firstName: user.person.firstName, kind: user.passwordHash ? 'reset' : 'invite' }
  }

  /** Set the password from a link; the link is consumed and other sessions are signed out. */
  async acceptLink(token: string, password: string): Promise<AuthResponse> {
    const { id } = await this.findByLink(token)
    const columns = await passwordColumns(password)
    const updated = await this.prisma.$transaction(async (tx) => {
      // The link again: hashing takes time, and someone else may have used or replaced it meanwhile.
      const { count } = await tx.user.updateMany({ where: { id, inviteTokenHash: hashToken(token) }, data: { ...columns, lastLoginAt: new Date() } })
      if (!count) throw new NotFoundException(LINK_INVALID)
      return tx.user.findUniqueOrThrow({ where: { id }, select: SESSION_SELECT })
    })
    return this.issue(updated)
  }

  private async issue(user: NonNullable<Awaited<ReturnType<typeof findSessionUser>>>): Promise<AuthResponse> {
    const payload: TokenPayload = { sub: user.id, ver: user.tokenVersion }
    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(payload, { secret: process.env.JWT_ACCESS_SECRET, expiresIn: (process.env.JWT_ACCESS_TTL ?? '15m') as never }),
      this.jwt.signAsync(payload, { secret: process.env.JWT_REFRESH_SECRET, expiresIn: (process.env.JWT_REFRESH_TTL ?? '30d') as never }),
    ])
    return { accessToken, refreshToken, user: toAuthUser(user) }
  }
}
