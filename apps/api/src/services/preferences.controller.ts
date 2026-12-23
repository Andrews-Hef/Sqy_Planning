import { Body, Controller, ForbiddenException, Injectable, NotFoundException, Param, Put } from '@nestjs/common'
import type { AuthUser, DayMoment, ServicePreference } from '@rassemble/shared'
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator'
import { CurrentUser, isAdmin } from '../auth/decorators'
import { Clearable } from '../common/clearable'
import { PREFERENCE_INCLUDE, toServicePreference } from '../common/mappers'
import { PrismaService } from '../prisma/prisma.service'
import { DAY_MOMENTS } from './rules'

/** Replaces the whole preference. */
export class ServicePreferenceDto {
  /** Absent or null: no limit. */
  @Clearable() @IsInt() @Min(1) @Max(31) maxPerMonth?: number | null
  /** Empty: no preferred type. */
  @IsArray() @ArrayMaxSize(50) @ArrayUnique() @IsString({ each: true }) serviceTypeIds: string[]
  /** Empty: no preferred part of the day. Absent: unchanged, so that a page opened before this field existed erases nothing. */
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(DAY_MOMENTS, { each: true }) moments?: DayMoment[]
  /** Prefers to serve on the same day as their household. Absent: no. Saved even without a household, and the answer never tells. */
  @IsOptional() @IsBoolean() withHousehold?: boolean
}

@Injectable()
export class PreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Admins change anyone's; members only their own. */
  async save(user: AuthUser, personId: string, dto: ServicePreferenceDto): Promise<ServicePreference> {
    if (!isAdmin(user) && personId !== user.personId) throw new ForbiddenException('Vous ne pouvez changer que vos propres préférences')
    if (!(await this.prisma.person.findUnique({ where: { id: personId }, select: { id: true } }))) throw new NotFoundException('Personne introuvable')

    const maxPerMonth = dto.maxPerMonth ?? null
    const withHousehold = dto.withHousehold ?? false
    const types = dto.serviceTypeIds.map((id) => ({ id }))
    const moments = dto.moments && DAY_MOMENTS.filter((m) => dto.moments?.includes(m))
    const row = await this.prisma.servicePreference.upsert({
      where: { personId },
      create: { personId, maxPerMonth, moments, withHousehold, serviceTypes: { connect: types } },
      update: { maxPerMonth, moments, withHousehold, serviceTypes: { set: types } },
      include: PREFERENCE_INCLUDE,
    })
    // Nothing wished: nothing kept.
    await this.prisma.servicePreference.deleteMany({ where: { personId, maxPerMonth: null, serviceTypes: { none: {} }, moments: { isEmpty: true }, withHousehold: false } })
    return toServicePreference(row)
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
