import { BadRequestException, Body, Controller, Delete, ForbiddenException, HttpCode, Injectable, NotFoundException, Param, Post } from '@nestjs/common'
import type { AuthUser } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator'
import { CurrentUser, isAdmin } from '../auth/decorators'
import { isRealDay } from '../common/days'
import { toUnavailability } from '../common/mappers'
import { createOnce } from '../common/once'
import { trim } from '../common/requests'
import { PrismaService } from '../prisma/prisma.service'

const DAY = /^\d{4}-\d{2}-\d{2}$/

export class CreateUnavailabilityDto {
  @IsOptional() @IsUUID() id?: string
  /** Admins only: whose unavailability it is. Members always declare their own. */
  @IsOptional() @IsString() personId?: string
  @Matches(DAY, { message: 'Date de début invalide.' }) startDate: string
  @Matches(DAY, { message: 'Date de fin invalide.' }) endDate: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) reason?: string
}

@Injectable()
export class UnavailabilitiesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(user: AuthUser, dto: CreateUnavailabilityDto) {
    if (!isRealDay(dto.startDate) || !isRealDay(dto.endDate)) throw new BadRequestException('Date invalide.')
    if (dto.endDate < dto.startDate) throw new BadRequestException('La date de fin doit être après la date de début.')
    const personId = isAdmin(user) && dto.personId ? dto.personId : user.personId
    const data = { id: dto.id, personId, startDate: new Date(dto.startDate), endDate: new Date(dto.endDate), reason: dto.reason ?? '' }
    return createOnce(
      this.prisma,
      { user, kind: 'unavailability', request: dto },
      async (tx) => toUnavailability(await tx.unavailability.create({ data })),
      async (tx, id) => {
        const row = await tx.unavailability.findUnique({ where: { id } })
        return row && (isAdmin(user) || row.personId === user.personId) ? toUnavailability(row) : null
      },
    )
  }

  /** Admins remove anyone's; members only their own, even with the planning, which only reads the others'. */
  async remove(user: AuthUser, id: string) {
    const row = await this.prisma.unavailability.findUnique({ where: { id } })
    if (!row) throw new NotFoundException('Indisponibilité introuvable')
    if (!isAdmin(user) && row.personId !== user.personId) throw new ForbiddenException('Vous ne pouvez supprimer que vos propres indisponibilités')
    await this.prisma.unavailability.delete({ where: { id } })
  }
}

/** Open to members, for their own unavailabilities (checked in the service). */
@Controller('unavailabilities')
export class UnavailabilitiesController {
  constructor(private readonly service: UnavailabilitiesService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateUnavailabilityDto) {
    return this.service.create(user, dto)
  }

  @Delete(':id') @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.remove(user, id)
  }
}
