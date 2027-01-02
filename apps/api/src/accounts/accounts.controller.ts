import { BadRequestException, Body, ConflictException, Controller, Delete, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post, Put } from '@nestjs/common'
import { PartialType } from '@nestjs/swagger'
import type { Account, AccountLink, AuthUser } from '@rassemble/shared'
import { Type } from 'class-transformer'
import { ArrayUnique, IsArray, IsBoolean, IsDefined, IsEmail, IsIn, IsObject, IsOptional, IsString, Matches, ValidateNested } from 'class-validator'
import { CurrentUser, Roles } from '../auth/decorators'
import { INVITE_TTL_MS, newLinkToken, RESET_TTL_MS } from '../auth/tokens'
import { releaseAssigned } from '../common/assignee'
import { lockAccessRoles, lockAccount, lockAdmins } from '../common/locks'
import { replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { updated } from '../common/updated'
import type * as db from '../generated/prisma/client'
import { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { ViewAsController, ViewAsService } from './view-as.controller'

const ROLES = ['admin', 'member'] as const

class AccessRoleIdsDto {
  @IsArray() @ArrayUnique() @IsString({ each: true }) @Matches(/^[\w-]{1,64}$/, { each: true }) accessRoleIds: string[]
}

class CreateAccountDto extends PartialType(AccessRoleIdsDto) {
  @IsString() personId: string
  @IsEmail({}, { message: 'Adresse e-mail invalide' }) email: string
  @IsIn(ROLES) role: (typeof ROLES)[number]
}

class UpdateAccountDto {
  @IsOptional() @IsEmail({}, { message: 'Adresse e-mail invalide' }) email?: string
  @IsOptional() @IsIn(ROLES) role?: (typeof ROLES)[number]
}

export class AssignAccessRolesDto extends AccessRoleIdsDto {
  @IsDefined() @IsObject() @ValidateNested() @Type(() => AccessRoleIdsDto) previous: AccessRoleIdsDto
}

class DonationsAccessDto {
  @IsBoolean() seesDonations: boolean
}

class PastoralAccessDto {
  @IsBoolean() seesPastoral: boolean
}

export const ACCOUNT_INCLUDE = { accessRoles: { select: { id: true } } } as const

export const toAccount = (u: db.User & { accessRoles?: { id: string }[] }): Account => ({
  id: u.id,
  personId: u.personId,
  email: u.email,
  role: u.role,
  accessRoleIds: (u.accessRoles ?? []).map(({ id }) => id).sort(),
  seesDonations: u.seesDonations,
  seesPastoral: u.seesPastoral,
  status: u.passwordHash ? 'active' : 'invited',
  ...(u.lastLoginAt && { lastLoginAt: u.lastLoginAt.toISOString() }),
  ...(u.inviteExpiresAt && u.inviteExpiresAt > new Date() && { linkExpiresAt: u.inviteExpiresAt.toISOString() }),
})

const HAS_ACCESS = 'Cette personne a déjà un accès'
const EMAIL_TAKEN = 'Cette adresse e-mail est déjà utilisée par un autre compte'

const MEMBERS_ONLY = 'Les rôles délégués sont réservés aux comptes membres.'

const isDuplicate = (err: unknown): err is Prisma.PrismaClientKnownRequestError => err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'

/** Maps unique-constraint violations to a readable 409. */
export function rethrowConflict(err: unknown): never {
  if (isDuplicate(err)) {
    // The database only names the constraint: users_personId_key or users_email_key.
    throw new ConflictException(JSON.stringify(err.meta)?.includes('personId') ? HAS_ACCESS : EMAIL_TAKEN)
  }
  throw err
}

/** The delegated roles to give, once lockAccessRoles is held: one removed meanwhile is refused. */
async function existingRoles(tx: Prisma.TransactionClient, ids: string[]) {
  const roles = ids.length ? await tx.accessRole.findMany({ where: { id: { in: ids } }, select: { id: true } }) : []
  if (roles.length !== ids.length) throw new ConflictException('Un rôle sélectionné n’existe plus. Rechargez la page et choisissez de nouveau les rôles.')
  return roles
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

  private async get(id: string, tx: Prisma.TransactionClient = this.prisma) {
    const user = await tx.user.findUnique({ where: { id }, include: ACCOUNT_INCLUDE })
    if (!user) throw new NotFoundException('Compte introuvable')
    return user
  }

  /** Create an access for a person, with its delegated roles if any: no password yet, an invitation link instead. */
  async create(dto: CreateAccountDto): Promise<{ account: Account; link: AccountLink }> {
    const person = await this.prisma.person.findUnique({ where: { id: dto.personId }, select: { id: true } })
    if (!person) throw new NotFoundException('Personne introuvable')
    const { token, hash } = newLinkToken()
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS)
    const accessRoleIds = dto.accessRoleIds ?? []
    if (accessRoleIds.length && dto.role !== 'member') throw new BadRequestException(MEMBERS_ONLY)
    const user = await this.prisma
      .$transaction(async (tx) => {
        await lockAccessRoles(tx)
        return tx.user.create({
          data: { personId: dto.personId, email: dto.email.trim().toLowerCase(), role: dto.role, inviteTokenHash: hash, inviteExpiresAt: expiresAt, accessRoles: { connect: await existingRoles(tx, accessRoleIds) } },
          include: ACCOUNT_INCLUDE,
        })
      })
      .catch(async (err: unknown) => {
        // The first answer was lost, and the link with it: only its hash is kept.
        const existing = isDuplicate(err) && (await this.prisma.user.findUnique({ where: { personId: dto.personId }, select: { passwordHash: true } }))
        if (existing) throw new ConflictException(existing.passwordHash ? HAS_ACCESS : `${HAS_ACCESS}. S’il vous manque son lien d’invitation, rechargez la page, puis créez un nouveau lien depuis sa fiche.`)
        return rethrowConflict(err)
      })
    return { account: toAccount(user), link: { token, expiresAt: expiresAt.toISOString() } }
  }

  async update(actor: AuthUser, id: string, dto: UpdateAccountDto): Promise<Account> {
    return this.prisma
      .$transaction(async (tx) => {
        await lockAdmins(tx)
        await lockAccessRoles(tx)
        await lockAccount(tx, id)
        const user = await this.get(id, tx)
        const email = dto.email?.trim().toLowerCase()
        const roleChanged = dto.role !== undefined && dto.role !== user.role
        // Admins can't demote themselves: there is always at least one admin left.
        if (roleChanged && user.id === actor.id) throw new BadRequestException('Vous ne pouvez pas retirer vos propres droits d’administrateur')
        if (!roleChanged && (email ?? user.email) === user.email) return replayed(toAccount(user))
        if (roleChanged && dto.role !== 'admin') await keepAnAdmin(tx, user.personId)
        const row = updated(await tx.user.update({
          where: { id },
          data: {
            email,
            // A change of base role clears delegated responsibilities, the gifts and the pastoral notes included, and invalidates every session.
            ...(roleChanged && { role: dto.role, tokenVersion: { increment: 1 }, accessRoles: { set: [] }, seesDonations: false, seesPastoral: false }),
          },
          include: ACCOUNT_INCLUDE,
        }))
        // Tasks and pathways are for admins: a member keeps none, and they show up again without anyone in charge.
        if (row.role !== 'admin') await releaseAssigned(tx, id)
        return toAccount(row)
      })
      .catch(rethrowConflict)
  }

  /** Replace the delegated roles atomically, on a member account only. */
  assignAccessRoles(actor: AuthUser, id: string, dto: AssignAccessRolesDto): Promise<Account> {
    return this.prisma.$transaction(async (tx) => {
      await lockAccessRoles(tx)
      await lockAccount(tx, id)
      const user = await this.get(id, tx)
      if (user.id === actor.id) throw new BadRequestException('Vous ne pouvez pas modifier vos propres rôles délégués.')
      if (user.role !== 'member') throw new BadRequestException(MEMBERS_ONLY)
      const accessRoleIds = [...dto.accessRoleIds].sort()
      const sent = { accessRoleIds, previous: { accessRoleIds: [...dto.previous.accessRoleIds].sort() } }
      const current = toAccount(user)
      if (checkPrevious(sent, current)) return replayed(current)
      return toAccount(updated(await tx.user.update({
        where: { id },
        data: { accessRoles: { set: await existingRoles(tx, accessRoleIds) }, tokenVersion: { increment: 1 } },
        include: ACCOUNT_INCLUDE,
      })))
    })
  }

  /** Admins decide who has a personal right, themselves included. The rights are read at each request: no session to cut. */
  setPersonalRight(id: string, right: DonationsAccessDto | PastoralAccessDto): Promise<Account> {
    return this.prisma.$transaction(async (tx) => {
      await lockAccount(tx, id)
      const user = await this.get(id, tx)
      const current = toAccount(user)
      if (Object.entries(right).every(([key, given]) => user[key as keyof typeof right] === given)) return replayed(current)
      return toAccount(updated(await tx.user.update({ where: { id }, data: right, include: ACCOUNT_INCLUDE })))
    })
  }

  /**
   * New one-time link: an invitation if the account was never activated,
   * a password reset otherwise. Replaces any previous link.
   */
  async newLink(id: string): Promise<{ account: Account; link: AccountLink }> {
    const user = await this.get(id)
    const { token, hash } = newLinkToken()
    const expiresAt = new Date(Date.now() + (user.passwordHash ? RESET_TTL_MS : INVITE_TTL_MS))
    const saved = updated(await this.prisma.user.update({ where: { id }, data: { inviteTokenHash: hash, inviteExpiresAt: expiresAt }, include: ACCOUNT_INCLUDE }))
    return { account: toAccount(saved), link: { token, expiresAt: expiresAt.toISOString() } }
  }

  /** Remove the access (the person stays in the directory, and their tasks and follow-ups stay without anyone in charge). */
  async remove(actor: AuthUser, id: string) {
    await this.prisma.$transaction(async (tx) => {
      await lockAdmins(tx)
      await lockAccessRoles(tx)
      await lockAccount(tx, id)
      const user = await this.get(id, tx)
      if (user.id === actor.id) throw new BadRequestException('Vous ne pouvez pas retirer votre propre accès')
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

  @Put(':id/access-roles')
  assignAccessRoles(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() dto: AssignAccessRolesDto) {
    return this.service.assignAccessRoles(actor, id, dto)
  }

  @Put(':id/donations')
  setDonationsAccess(@Param('id') id: string, @Body() dto: DonationsAccessDto) {
    return this.service.setPersonalRight(id, { seesDonations: dto.seesDonations })
  }

  @Put(':id/pastoral')
  setPastoralAccess(@Param('id') id: string, @Body() dto: PastoralAccessDto) {
    return this.service.setPersonalRight(id, { seesPastoral: dto.seesPastoral })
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

@Module({ controllers: [AccountsController, ViewAsController], providers: [AccountsService, ViewAsService] })
export class AccountsModule {}
