import { Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Injectable, Module, Param, Patch, Post, UseGuards } from '@nestjs/common'
import { Throttle, ThrottlerGuard } from '@nestjs/throttler'
import type { Account, AccountRequestReceipt, AccountRequestSettings, AuthUser, Person } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { IsBoolean, IsEmail, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator'
import { ACCOUNT_INCLUDE, rethrowConflict, toAccount } from '../accounts/accounts.controller'
import { NewPasswordDto } from '../auth/auth.controller'
import { CurrentUser, Public, Roles } from '../auth/decorators'
import { hashPassword } from '../auth/passwords'
import { runAutomations } from '../automations/rules'
import { today } from '../calendar/rules'
import { holdPeople, lockAccountRequest, lockAccountRequests, lockRow } from '../common/locks'
import { toPerson } from '../common/mappers'
import { createOnce, PUBLIC, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { goneMessage } from '../common/prisma-exception.filter'
import { tooLong, trim } from '../common/requests'
import type * as db from '../generated/prisma/client'
import type { Prisma } from '../generated/prisma/client'
import { checkFiche } from '../people/checks'
import { PrismaService } from '../prisma/prisma.service'
import { adminAudience, Concerns } from '../realtime/audience'
import { MAX_WAITING, MESSAGE_MAX, seen, toAccountRequestSettings } from './rules'

type Tx = Prisma.TransactionClient

const CLOSED = 'Les demandes de compte ne sont pas ouvertes.'
const FULL = 'Trop de demandes attendent déjà une réponse. Réessayez plus tard, ou parlez-en à un responsable.'
const DECIDED = 'Cette demande vient d’être traitée par un autre administrateur.'
const CHANGED = 'La fiche ou la demande a changé depuis que vous l’avez lue. Rien n’a été enregistré : relisez-la, puis recommencez.'

const MINUTE = 60_000

/** Same limits as a fiche, so that a request can always be accepted as it is. */
class CreateAccountRequestDto extends NewPasswordDto {
  @IsUUID() id: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le prénom est obligatoire.' }) @MaxLength(80) firstName: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le nom est obligatoire.' }) @MaxLength(80) lastName: string
  @Transform(trim) @IsEmail({}, { message: 'Adresse e-mail invalide' }) @MaxLength(200) email: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) phone?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(MESSAGE_MAX, { message: tooLong }) message?: string
}

class UpdateAccountRequestSettingsDto {
  @IsBoolean() enabled: boolean
  /** What the screen showed: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

class RejectAccountRequestDto {
  /** What the admin read of the request, and of the fiche chosen: see `seen`. */
  @IsObject() previous: object
}

class AcceptAccountRequestDto extends RejectAccountRequestDto {
  /** The account to create. */
  @IsUUID() id: string
  /** Fiche without an account to link; absent: a new one. */
  @IsOptional() @IsString() @IsNotEmpty() personId?: string
}

const WITH_ACCOUNT = { user: { include: ACCOUNT_INCLUDE } } as const

@Injectable()
export class AccountRequestsService {
  constructor(private readonly prisma: PrismaService) {}

  async settings(tx: Tx = this.prisma): Promise<AccountRequestSettings> {
    return toAccountRequestSettings(await tx.organization.findUnique({ where: { id: 1 } }))
  }

  updateSettings(dto: UpdateAccountRequestSettingsDto): Promise<AccountRequestSettings> {
    return this.prisma.$transaction(async (tx) => {
      await lockRow(tx, 'organization', 1)
      const current = await this.settings(tx)
      if (checkPrevious(dto, current)) return replayed(current)
      const data = { acceptsAccountRequests: dto.enabled }
      return toAccountRequestSettings(await tx.organization.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data }))
    })
  }

  private async checkOpen(tx: Tx) {
    if (!(await this.settings(tx)).enabled) throw new ForbiddenException(CLOSED)
  }

  /**
   * The answer and the work done are the same whatever is known of the address. A request is kept even when the
   * address already has an account or a fiche: only the admins are told. The first request of an address stays as it is.
   */
  async create({ id, password, email, ...rest }: CreateAccountRequestDto): Promise<AccountRequestReceipt> {
    checkFiche(rest)
    await this.checkOpen(this.prisma)
    const data = { ...rest, email: email.toLowerCase() }
    const passwordHash = await hashPassword(password)
    const receipt = async (): Promise<AccountRequestReceipt> => ({ received: true })
    // Without the password: what is kept of a sending is a quick hash, easy to guess from.
    return createOnce(this.prisma, { user: PUBLIC, kind: 'accountRequest', request: { ...data, id } }, async (tx) => {
      await lockAccountRequests(tx)
      await this.checkOpen(tx)
      // Counts everybody's requests, before the address is looked up: the refusal says nothing about it.
      if ((await tx.accountRequest.count()) >= MAX_WAITING) throw new ConflictException(FULL)
      await tx.accountRequest.createMany({ data: [{ ...data, id, passwordHash }], skipDuplicates: true })
      return receipt()
    }, receipt)
  }

  /** The request, held until the end: of two admins deciding together, one is refused. */
  private async hold(tx: Tx, id: string) {
    if (!(await lockAccountRequest(tx, id))) throw new ConflictException(DECIDED)
    return tx.accountRequest.findUniqueOrThrow({ where: { id } })
  }

  /** The account is always a member's, without any role: an admin gives more from the fiche. */
  accept(user: AuthUser, requestId: string, dto: AcceptAccountRequestDto): Promise<{ account: Account; person: Person }> {
    const { id, personId, previous } = dto
    const create = async (tx: Tx) => {
      const request = await this.hold(tx, requestId)
      if (personId) await holdPeople(tx, [personId])
      const chosen = personId ? await tx.person.findUnique({ where: { id: personId } }) : null
      if (personId && !chosen) throw new ConflictException(goneMessage('personId'))
      checkPrevious({ previous }, seen(request, chosen), CHANGED)

      const person = chosen ?? (await this.newFiche(tx, request))
      const account = await tx.user.create({ data: { id, personId: person.id, email: request.email, role: 'member', passwordHash: request.passwordHash }, include: ACCOUNT_INCLUDE })
      await tx.accountRequest.delete({ where: { id: requestId } })
      return { account: toAccount(account), person: toPerson(person) }
    }
    return createOnce(this.prisma, { user, kind: 'account', request: { ...dto, requestId } }, create, async (tx, accountId) => {
      const person = await tx.person.findFirst({ where: { user: { id: accountId } }, include: WITH_ACCOUNT })
      return person?.user ? { account: toAccount(person.user), person: toPerson(person) } : null
    }).catch(rethrowConflict)
  }

  private async newFiche(tx: Tx, { firstName, lastName, email, phone }: db.AccountRequest) {
    const person = await tx.person.create({ data: { firstName, lastName, email, phone, status: 'visiteur', tags: [], joinedAt: new Date(today()) } })
    await runAutomations(tx, { trigger: 'newVisitor', personId: person.id })
    return person
  }

  /** Nothing of the request is kept, the password included: the person may ask again. */
  reject(id: string, { previous }: RejectAccountRequestDto): Promise<{ id: string }> {
    return this.prisma.$transaction(async (tx) => {
      checkPrevious({ previous }, seen(await this.hold(tx, id)), CHANGED)
      await tx.accountRequest.delete({ where: { id } })
      return { id }
    })
  }
}

@Controller('account-requests')
export class AccountRequestsController {
  constructor(private readonly service: AccountRequestsService) {}

  /** Read by the sign-in page, before anyone signs in: whether to offer the form, nothing else. */
  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 400, ttl: MINUTE } })
  @Get('settings')
  settings() {
    return this.service.settings()
  }

  /** Limited by address, and for each e-mail like a sign-in (auth.module.ts): a whole hall may ask together. */
  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 60, ttl: MINUTE } })
  @Concerns(adminAudience)
  @Post()
  create(@Body() dto: CreateAccountRequestDto) {
    return this.service.create(dto)
  }

  @Roles('admin')
  @Concerns(adminAudience)
  @Patch('settings')
  updateSettings(@Body() dto: UpdateAccountRequestSettingsDto) {
    return this.service.updateSettings(dto)
  }

  /** Everyone is told: they all receive the name of a new fiche. */
  @Roles('admin')
  @Post(':id/accept')
  accept(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: AcceptAccountRequestDto) {
    return this.service.accept(user, id, dto)
  }

  @Roles('admin')
  @Concerns(adminAudience)
  @Post(':id/reject')
  @HttpCode(200)
  reject(@Param('id') id: string, @Body() dto: RejectAccountRequestDto) {
    return this.service.reject(id, dto)
  }
}

@Module({ controllers: [AccountRequestsController], providers: [AccountRequestsService] })
export class AccountRequestsModule {}
