import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Injectable, InternalServerErrorException, NotFoundException, Param, Post } from '@nestjs/common'
import type { AuthUser, MergeChoices, MergePreview, MergeRequest, MergeSource, Person } from '@rassemble/shared'
import { Type } from 'class-transformer'
import { ArrayMaxSize, ArrayUnique, IsArray, IsIn, IsNotEmpty, IsObject, IsOptional, IsString, ValidateNested } from 'class-validator'
import { can, CurrentUser, Roles } from '../auth/decorators'
import { RegistrationsService } from '../calendar/registrations.controller'
import { holdFields, holdTypes, lockPeople } from '../common/locks'
import { toPerson } from '../common/mappers'
import { snapshot } from '../common/snapshot'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { FIELDS_MAX } from './custom-fields'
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
    return { ...ids, tx, actorId: actor.id, actorPersonId: actor.personId, seesDonations: can(actor, 'giving'), seesPastoral: can(actor, 'pastoral') && !Object.values(ids).includes(actor.personId), promote: (t, eventId) => this.registrations.promote(t, eventId), customChoices: new Map(customChoices.map((c) => [c.fieldId, c.source])) }
  }

  private async load(tx: Tx, { kept, absorbed }: MergeIds) {
    if (kept === absorbed) throw new BadRequestException('Choisissez deux fiches différentes.')
    const people = await tx.person.findMany({ where: { id: { in: [kept, absorbed] } } })
    const find = (id: string, gone: string) => {
      const person = people.find((p) => p.id === id)
      if (!person) throw new NotFoundException(gone)
      return person
    }
    return {
      kept: find(kept, 'La fiche à garder n’existe plus : elle a été supprimée ou fusionnée. Rechargez la page.'),
      absorbed: find(absorbed, 'L’autre fiche n’existe plus : la fusion a déjà été faite, ou la fiche a été supprimée. Rechargez la page.'),
    }
  }

  /** Read-only. */
  async preview(actor: AuthUser, ids: MergeIds): Promise<MergePreview> {
    const plans = await snapshot(this.prisma, async (tx) => {
      await this.load(tx, ids)
      return planRelations(this.context(tx, actor, ids))
    })
    return {
      relations: plans.flatMap(({ key, label, moved, merged = 0, detail }) => (moved + merged > 0 ? [{ key, label, moved, merged, ...(detail && { detail }) }] : [])),
      // The private conversations are planned in two halves, which may say the same thing.
      warnings: [...new Set(plans.flatMap((p) => p.warnings ?? []))],
      blockers: [...new Set(plans.flatMap((p) => p.blockers ?? []))],
    }
  }

  /** Events both are signed up for, and their households: what lockPeople must have seen before it holds the fiches. */
  private async shared(tx: Tx, ids: MergeIds) {
    const where = { personId: { in: [ids.kept, ids.absorbed] } }
    const registrations = await tx.registration.findMany({ where, select: { personId: true, eventId: true } })
    const households = await tx.householdMember.findMany({ where, select: { householdId: true } })
    return {
      events: pairRows(registrations, ids, (r) => r.eventId).pairs.map((p) => p.key).sort(),
      households: [...new Set(households.map((h) => h.householdId))].sort(),
    }
  }

  /** Holds everything the merge relies on until the end of the transaction: see the order in common/locks.ts. */
  private async lock(tx: Tx, ids: MergeIds) {
    await holdFields(tx)
    const held = await this.shared(tx, ids)
    await lockPeople(tx, [ids.kept, ids.absorbed])
    await holdTypes(tx)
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
          throw new BadRequestException(`Les remarques réunies dépassent ${NOTES_MAX} caractères : raccourcissez-les sur une des fiches, ou gardez celles d’une seule.`)
        }
        const plans = await planRelations(this.context(tx, actor, ids, customChoices))
        const blockers = [...new Set(plans.flatMap((p) => p.blockers ?? []))]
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
