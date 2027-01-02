import { BadRequestException, ConflictException, Controller, HttpCode, Injectable, NotFoundException, Param, Post } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import type { AuthUser, JournalType, ViewAsSession } from '@rassemble/shared'
import { CurrentUser, Roles } from '../auth/decorators'
import { findSessionUser, SESSION_SELECT } from '../auth/session'
import { VIEW_AS_MS, viewedUser, type ViewAsPayload } from '../auth/view-as'
import { PrismaService } from '../prisma/prisma.service'
import { Concerns } from '../realtime/audience'

@Injectable()
export class ViewAsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  /** See auth/view-as.ts for what this access allows. */
  async start(admin: AuthUser, id: string): Promise<ViewAsSession> {
    if (id === admin.id) throw new BadRequestException('Vous voyez déjà l’application avec votre propre compte.')
    const viewed = await this.prisma.user.findUnique({ where: { id }, select: { ...SESSION_SELECT, passwordHash: true } })
    if (!viewed) throw new NotFoundException('Compte introuvable')
    if (viewed.role === 'admin') throw new ConflictException('On ne peut pas voir l’application comme un autre super-administrateur.')
    if (!viewed.passwordHash) throw new ConflictException('Cette personne n’a pas encore accepté son invitation.')
    const by = await findSessionUser(this.prisma, admin.id)
    const payload: ViewAsPayload = { viewed: id, viewedVer: viewed.tokenVersion, by: admin.id, byVer: by?.tokenVersion ?? -1 }
    const user = viewedUser(payload, viewed, by)
    // First, so that no access is ever given without its line. It names the fiche, which the journal opens.
    await this.prisma.journalEntry.create({ data: { authorId: admin.id, action: 'export', type: 'viewAs' satisfies JournalType, objectId: viewed.personId } })
    const accessToken = await this.jwt.signAsync(payload, { secret: process.env.JWT_ACCESS_SECRET, expiresIn: VIEW_AS_MS / 1000 })
    return { accessToken, expiresInMs: VIEW_AS_MS, user }
  }
}

/** Never delegated. */
@Roles('admin')
@Controller('accounts')
export class ViewAsController {
  constructor(private readonly service: ViewAsService) {}

  // Nothing changes for anyone.
  @Concerns(() => ({ id: { in: [] } }))
  @Post(':id/view-as')
  @HttpCode(200)
  start(@CurrentUser() admin: AuthUser, @Param('id') id: string) {
    return this.service.start(admin, id)
  }
}
