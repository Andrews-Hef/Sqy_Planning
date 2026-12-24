import { Body, ConflictException, Controller, ForbiddenException, Injectable, NotFoundException, Param, Put } from '@nestjs/common'
import type { AuthUser, DayMoment, ServicePreference } from '@rassemble/shared'
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, Max, Min, ValidateIf } from 'class-validator'
import { CurrentUser, isAdmin } from '../auth/decorators'
import { Clearable } from '../common/clearable'
import { holdPeople, holdTypes } from '../common/locks'
import { PREFERENCE_INCLUDE, toServicePreference } from '../common/mappers'
import { replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { goneMessage } from '../common/prisma-exception.filter'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { DAY_MOMENTS, preferenceFields } from './rules'

/** Replaces the whole preference; with `previous`, only the fields sent. */
export class ServicePreferenceDto {
  /** Absent or null: no limit. */
  @Clearable() @IsInt() @Min(1) @Max(31) maxPerMonth?: number | null
  /** Empty: no preferred type. Only optional with `previous`. */
  @ValidateIf((dto: ServicePreferenceDto) => !dto.previous || dto.serviceTypeIds !== undefined) @IsArray() @ArrayMaxSize(50) @ArrayUnique() @IsString({ each: true }) serviceTypeIds?: string[]
  /** Empty: no preferred part of the day. Absent: unchanged, so that a page opened before this field existed erases nothing. */
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(DAY_MOMENTS, { each: true }) moments?: DayMoment[]
  /** Prefers to serve on the same day as their household. Absent: no. Saved even without a household, and the answer never tells. */
  @IsOptional() @IsBoolean() withHousehold?: boolean
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

/** A form left open may still offer a type deleted since. */
export async function checkTypes(tx: Prisma.TransactionClient, ids: string[]) {
  if ((await tx.serviceType.count({ where: { id: { in: ids } } })) < new Set(ids).size) throw new ConflictException(goneMessage('serviceTypeId'))
}

@Injectable()
export class PreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Admins change anyone's; members only their own. */
  async save(user: AuthUser, personId: string, dto: ServicePreferenceDto): Promise<ServicePreference> {
    if (!isAdmin(user) && personId !== user.personId) throw new ForbiddenException('Vous ne pouvez changer que vos propres préférences')
    return this.prisma.$transaction(async (tx) => {
      // The fiche, not the preference: the first time, there is no row to lock yet.
      if (!(await holdPeople(tx, [personId])).length) throw new NotFoundException('Personne introuvable')
      await holdTypes(tx)
      const { previous, ...sent } = dto
      const row = await tx.servicePreference.findUnique({ where: { personId }, include: PREFERENCE_INCLUDE })
      const current: Omit<ServicePreference, 'personId'> = row ? toServicePreference(row) : { serviceTypeIds: [], moments: [], withHousehold: false }
      const same = checkPrevious({ ...preferenceFields(sent), previous: previous && preferenceFields(previous) }, preferenceFields(current))
      // Without `previous`, a field left out is reset: what is sent does not tell everything.
      if (same && previous) return replayed({ ...current, personId })
      await checkTypes(tx, sent.serviceTypeIds ?? [])

      /** What a field left out becomes. */
      const kept: Partial<ServicePreference> = previous ? current : { moments: current.moments }
      const { serviceTypeIds = kept.serviceTypeIds ?? [], moments = kept.moments, withHousehold = kept.withHousehold ?? false } = sent
      const maxPerMonth = sent.maxPerMonth === undefined ? (kept.maxPerMonth ?? null) : sent.maxPerMonth
      const types = serviceTypeIds.map((id) => ({ id }))
      const columns = { maxPerMonth, moments: DAY_MOMENTS.filter((m) => moments?.includes(m)), withHousehold }
      const saved = await tx.servicePreference.upsert({
        where: { personId },
        create: { ...columns, personId, serviceTypes: { connect: types } },
        update: { ...columns, serviceTypes: { set: types } },
        include: PREFERENCE_INCLUDE,
      })
      // Nothing wished: nothing kept.
      await tx.servicePreference.deleteMany({ where: { personId, maxPerMonth: null, serviceTypes: { none: {} }, moments: { isEmpty: true }, withHousehold: false } })
      return toServicePreference(saved)
    })
  }
}

/** Open to members, for their own preferences (checked in the service). They are read from /bootstrap. */
@Controller('service-preferences')
export class PreferencesController {
  constructor(private readonly service: PreferencesService) {}

  @Put(':personId')
  save(@CurrentUser() user: AuthUser, @Param('personId') personId: string, @Body() dto: ServicePreferenceDto) {
    return this.service.save(user, personId, dto)
  }
}
