import { BadRequestException, Body, ConflictException, Controller, Delete, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import type { Account, AccountLink, AuthUser } from '@rassemble/shared'
import { IsEmail, IsIn, IsOptional, IsString } from 'class-validator'
import { CurrentUser, Roles } from '../auth/decorators'
import { INVITE_TTL_MS, newLinkToken, RESET_TTL_MS } from '../auth/tokens'
import { releaseAssigned } from '../common/assignee'
import { lockAdmins } from '../common/locks'
import type * as db from '../generated/prisma/client'
import { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'

const ROLES = ['admin', 'member'] as const

class CreateAccountDto {
  @IsString() personId: string
  @IsEmail({}, { message: 'Adresse e-mail invalide' }) email: string
  @IsIn(ROLES) role: (typeof ROLES)[number]
}

class UpdateAccountDto {
  @IsOptional() @IsEmail({}, { message: 'Adresse e-mail invalide' }) email?: string
  @IsOptional() @IsIn(ROLES) role?: (typeof ROLES)[number]
}

export const toAccount = (u: db.User): Account => ({
  id: u.id,
  personId: u.personId,
  email: u.email,
  role: u.role,
  status: u.passwordHash ? 'active' : 'invited',
  ...(u.lastLoginAt && { lastLoginAt: u.lastLoginAt.toISOString() }),
  ...(u.inviteExpiresAt && u.inviteExpiresAt > new Date() && { linkExpiresAt: u.inviteExpiresAt.toISOString() }),
})

const EMAIL_TAKEN = 'Cette adresse e-mail est déjà utilisée par un autre compte'

/** Maps unique-constraint violations to a readable 409. */
function rethrowConflict(err: unknown): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    // The database only names the constraint: users_personId_key or users_email_key.
    throw new ConflictException(JSON.stringify(err.meta)?.includes('personId') ? 'Cette personne a déjà un accès' : EMAIL_TAKEN)
  }
  throw err
}

/** Call it before an access is removed or lowered: someone else must still be able to run the app. */
export async function keepAnAdmin(tx: Prisma.TransactionClient, leavingPersonId: string) {
  await lockAdmins(tx)
  const others = await tx.user.count({ where: { role: 'admin', passwordHash: { not: null }, personId: { not: leavingPersonId } } })
  if (!others) throw new ConflictException('Il doit rester au moins un administrateur.')
}

@Injectable()
export class AccountsService {
  constructor(private readonly prisma: PrismaService) {}

  private async get(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } })
    if (!user) throw new NotFoundException('Compte introuvable')
    return user
  }

  /** Create an access for a person: no password yet, an invitation link instead. */
  async create(dto: CreateAccountDto): Promise<{ account: Account; link: AccountLink }> {
    const person = await this.prisma.person.findUnique({ where: { id: dto.personId }, select: { id: true } })
    if (!person) throw new NotFoundException('Personne introuvable')
    const { token, hash } = newLinkToken()
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS)
    const user = await this.prisma.user
      .create({
        data: { personId: dto.personId, email: dto.email.trim().toLowerCase(), role: dto.role, inviteTokenHash: hash, inviteExpiresAt: expiresAt },
      })
      .catch(rethrowConflict)
    return { account: toAccount(user), link: { token, expiresAt: expiresAt.toISOString() } }
  }

  async update(actor: AuthUser, id: string, dto: UpdateAccountDto): Promise<Account> {
    const user = await this.get(id)
    const roleChanged = dto.role !== undefined && dto.role !== user.role
    // Admins can't demote themselves: there is always at least one admin left.
    if (roleChanged && user.id === actor.id) throw new BadRequestException('Vous ne pouvez pas retirer vos propres droits d’administrateur')
    const updated = await this.prisma
      .$transaction(async (tx) => {
        if (roleChanged && dto.role !== 'admin') await keepAnAdmin(tx, user.personId)
        const saved = await tx.user.update({
          where: { id },
          data: {
            ...(dto.email !== undefined && { email: dto.email.trim().toLowerCase() }),
            ...(roleChanged && { role: dto.role, tokenVersion: { increment: 1 } }),
          },
        })
        // Tasks and pathways are for admins: a member keeps none, and they show up again without anyone in charge.
        if (saved.role !== 'admin') await releaseAssigned(tx, id)
        return saved
      })
      .catch(rethrowConflict)
    return toAccount(updated)
  }

  /**
   * New one-time link: an invitation if the account was never activated,
   * a password reset otherwise. Replaces any previous link.
   */
  async newLink(id: string): Promise<{ account: Account; link: AccountLink }> {
    const user = await this.get(id)
    const { token, hash } = newLinkToken()
    const expiresAt = new Date(Date.now() + (user.passwordHash ? RESET_TTL_MS : INVITE_TTL_MS))
    const updated = await this.prisma.user.update({ where: { id }, data: { inviteTokenHash: hash, inviteExpiresAt: expiresAt } })
    return { account: toAccount(updated), link: { token, expiresAt: expiresAt.toISOString() } }
  }

  /** Remove the access (the person stays in the directory, and their tasks and follow-ups stay without anyone in charge). */
  async remove(actor: AuthUser, id: string) {
    const user = await this.get(id)
    if (user.id === actor.id) throw new BadRequestException('Vous ne pouvez pas retirer votre propre accès')
    await this.prisma.$transaction(async (tx) => {
      await keepAnAdmin(tx, user.personId)
      await releaseAssigned(tx, id)
      await tx.user.delete({ where: { id } })
    })
  }
}

@Roles('admin')
@Controller('accounts')
export class AccountsController {
  constructor(private readonly service: AccountsService) {}

  @Post()
  create(@Body() dto: CreateAccountDto) {
    return this.service.create(dto)
  }

  @Patch(':id')
  update(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() dto: UpdateAccountDto) {
    return this.service.update(actor, id, dto)
  }

  @Post(':id/link')
  @HttpCode(200)
  newLink(@Param('id') id: string) {
    return this.service.newLink(id)
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.service.remove(actor, id)
  }
}

@Module({ controllers: [AccountsController], providers: [AccountsService] })
export class AccountsModule {}
