import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Injectable, InternalServerErrorException, NotFoundException, Param, Post } from '@nestjs/common'
import type { AuthUser, MergeChoices, MergePreview, MergeRequest, MergeSource, Person } from '@rassemble/shared'
import { Type } from 'class-transformer'
import { ArrayMaxSize, ArrayUnique, IsArray, IsIn, IsNotEmpty, IsObject, IsOptional, IsString, ValidateNested } from 'class-validator'
import { CurrentUser, Roles } from '../auth/decorators'
import { lockEvent, RegistrationsService } from '../calendar/registrations.controller'
import { toPerson } from '../common/mappers'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { FIELDS_MAX } from './custom-fields'
import { holdFields } from './custom-values'
import { lockHousehold } from './households.controller'
import { mergedFields, NOTES_MAX, pairRows, type MergeIds } from './merge'
import { planRelations, type MergeContext } from './merge-relations'

const ONE = ['kept', 'absorbed'] as const
const ONE_OR_BOTH = [...ONE, 'both'] as const

/** Every choice is required: nothing is dropped without the admin having said so. */
export class MergeChoicesDto implements MergeChoices {
  @IsIn(ONE) firstName: MergeSource
  @IsIn(ONE) lastName: MergeSource
  @IsIn(ONE) gender: MergeSource
  @IsIn(ONE) email: MergeSource
  @IsIn(ONE) phone: MergeSource
  @IsIn(ONE) address: MergeSource
  @IsIn(ONE) city: MergeSource
  @IsIn(ONE) birthdate: MergeSource
  @IsIn(ONE) status: MergeSource
  @IsIn(ONE) joinedAt: MergeSource
  @IsIn(ONE_OR_BOTH) tags: MergeSource | 'both'
  @IsIn(ONE_OR_BOTH) notes: MergeSource | 'both'
}

export class CustomChoiceDto {
  @IsString() @IsNotEmpty() fieldId: string
  @IsIn(ONE) source: MergeSource
}

export class MergeDto implements MergeRequest {
  @IsString() @IsNotEmpty() absorbedId: string
  @IsObject() @ValidateNested() @Type(() => MergeChoicesDto) choices: MergeChoicesDto
  @IsOptional() @IsArray() @ArrayMaxSize(FIELDS_MAX) @ArrayUnique((c?: CustomChoiceDto) => c?.fieldId) @ValidateNested({ each: true }) @Type(() => CustomChoiceDto) customChoices?: CustomChoiceDto[]
}

type Tx = Prisma.TransactionClient

@Injectable()
export class MergeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly registrations: RegistrationsService,
  ) {}

  private context(tx: Tx, actor: AuthUser, ids: MergeIds, customChoices: MergeRequest['customChoices'] = []): MergeContext {
    return { ...ids, tx, actorId: actor.id, promote: (t, eventId) => this.registrations.promote(t, eventId), customChoices: new Map(customChoices.map((c) => [c.fieldId, c.source])) }
  }

  private async load(tx: Tx, { kept, absorbed }: MergeIds) {
    if (kept === absorbed) throw new BadRequestException('Choisissez deux fiches différentes.')
    const people = await tx.person.findMany({ where: { id: { in: [kept, absorbed] } } })
    const find = (id: string) => {
      const person = people.find((p) => p.id === id)
      if (!person) throw new NotFoundException('Personne introuvable')
      return person
    }
    return { kept: find(kept), absorbed: find(absorbed) }
  }

  /** Read-only. */
  async preview(actor: AuthUser, ids: MergeIds): Promise<MergePreview> {
    await this.load(this.prisma, ids)
    const plans = await planRelations(this.context(this.prisma, actor, ids))
    return {
      relations: plans.flatMap(({ key, label, moved, merged = 0, detail }) => (moved + merged > 0 ? [{ key, label, moved, merged, ...(detail && { detail }) }] : [])),
      warnings: plans.flatMap((p) => p.warnings ?? []),
      blockers: plans.flatMap((p) => p.blockers ?? []),
    }
  }

  /** Events both are signed up for, and their households: other writes lock these before touching a fiche. */
  private async shared(tx: Tx, ids: MergeIds) {
    const where = { personId: { in: [ids.kept, ids.absorbed] } }
    const registrations = await tx.registration.findMany({ where, select: { personId: true, eventId: true } })
    const households = await tx.householdMember.findMany({ where, select: { householdId: true } })
    return {
      events: pairRows(registrations, ids, (r) => r.eventId).pairs.map((p) => p.key).sort(),
      households: [...new Set(households.map((h) => h.householdId))].sort(),
    }
  }

  /**
   * Holds everything the merge relies on until the end of the transaction. Custom fields, events and households
   * first, in the same order as sign-ups and household changes, to avoid deadlocks. Once the two
   * fiches are held, no other request can attach anything to them (foreign keys wait for the lock).
   */
  private async lock(tx: Tx, ids: MergeIds) {
    await holdFields(tx)
    const held = await this.shared(tx, ids)
    for (const id of held.events) await lockEvent(tx, id)
    for (const id of held.households) await lockHousehold(tx, id)
    await tx.$queryRaw`SELECT "id" FROM "people" WHERE "id" IN (${ids.kept}, ${ids.absorbed}) ORDER BY "id" FOR UPDATE`
    // A volunteer may be answering right now.
    await tx.$queryRaw`SELECT "id" FROM "assignments" WHERE "personId" IN (${ids.kept}, ${ids.absorbed}) ORDER BY "id" FOR UPDATE`
    const now = await this.shared(tx, ids)
    if (now.events.some((id) => !held.events.includes(id)) || now.households.some((id) => !held.households.includes(id))) throw new ConflictException('Ces fiches viennent d’être modifiées par quelqu’un d’autre. Réessayez.')
  }

  /** Deleting the fiche would silently delete (or detach) whatever is still linked to it: refuse instead. */
  private async ensureNothingLeft(tx: Tx, id: string) {
    const { _count, user, household, servicePreference } = await tx.person.findUniqueOrThrow({ where: { id }, select: { _count: true, user: { select: { id: true } }, household: { select: { personId: true } }, servicePreference: { select: { personId: true } } } })
    if (user || household || servicePreference || Object.values(_count).some((n) => n > 0)) throw new InternalServerErrorException('La fusion a échoué : des données n’ont pas pu être rattachées. Rien n’a été modifié.')
  }

  /** All or nothing: everything is checked again, attached to the kept fiche, then the absorbed one is deleted. */
  async merge(actor: AuthUser, keptId: string, { absorbedId, choices, customChoices }: MergeRequest): Promise<Person> {
    const ids = { kept: keptId, absorbed: absorbedId }
    return this.prisma.$transaction(
      async (tx) => {
        await this.lock(tx, ids)
        const { kept, absorbed } = await this.load(tx, ids)
        const data = mergedFields(kept, absorbed, choices)
        if ((data.notes?.length ?? 0) > NOTES_MAX) {
          throw new BadRequestException(`Les notes réunies dépassent ${NOTES_MAX} caractères : raccourcissez-les sur une des fiches, ou gardez celles d’une seule.`)
        }
        const plans = await planRelations(this.context(tx, actor, ids, customChoices))
        const blockers = plans.flatMap((p) => p.blockers ?? [])
        if (blockers.length) throw new ConflictException(blockers.join(' '))
        for (const plan of plans) await plan.apply()
        await this.ensureNothingLeft(tx, ids.absorbed)
        await tx.person.delete({ where: { id: ids.absorbed } })
        return toPerson(await tx.person.update({ where: { id: ids.kept }, data }))
      },
      { timeout: 30_000 },
    )
  }
}

@Roles('admin')
@Controller('people')
export class MergeController {
  constructor(private readonly service: MergeService) {}

  /** What merging `absorbedId` into `id` would do. */
  @Get(':id/merge/:absorbedId')
  preview(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Param('absorbedId') absorbedId: string) {
    return this.service.preview(actor, { kept: id, absorbed: absorbedId })
  }

  /** Irreversible. `id` is the fiche that stays. */
  @Post(':id/merge')
  @HttpCode(200)
  merge(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() dto: MergeDto) {
    return this.service.merge(actor, id, dto)
  }
}
