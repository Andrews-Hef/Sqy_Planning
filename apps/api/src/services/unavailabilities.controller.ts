import { BadRequestException, Body, Controller, Delete, ForbiddenException, HttpCode, Injectable, NotFoundException, Param, Post } from '@nestjs/common'
import type { AuthUser } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator'
import { CurrentUser, isAdmin } from '../auth/decorators'
import { toUnavailability } from '../common/mappers'
import { createOnce } from '../common/once'
import { PrismaService } from '../prisma/prisma.service'

const DAY = /^\d{4}-\d{2}-\d{2}$/

export class CreateUnavailabilityDto {
  @IsOptional() @IsUUID() id?: string
  /** Admins only: whose unavailability it is. Members always declare their own. */
  @IsOptional() @IsString() personId?: string
  @Matches(DAY, { message: 'Date de début invalide.' }) startDate: string
  @Matches(DAY, { message: 'Date de fin invalide.' }) endDate: string
  @IsOptional() @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value)) @IsString() @MaxLength(200) reason?: string
}

@Injectable()
export class UnavailabilitiesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(user: AuthUser, dto: CreateUnavailabilityDto) {
    if (Number.isNaN(Date.parse(dto.startDate)) || Number.isNaN(Date.parse(dto.endDate))) throw new BadRequestException('Date invalide.')
    if (dto.endDate < dto.startDate) throw new BadRequestException('La date de fin doit être après la date de début.')
    const personId = isAdmin(user) && dto.personId ? dto.personId : user.personId
    const data = { id: dto.id, personId, startDate: new Date(dto.startDate), endDate: new Date(dto.endDate), reason: dto.reason ?? '' }
    return createOnce(
      this.prisma,
      { user, kind: 'unavailability', request: dto },
      async (tx) => toUnavailability(await tx.unavailability.create({ data })),
      async (tx, id) => {
        const row = await tx.unavailability.findUnique({ where: { id } })
        return row && toUnavailability(row)
      },
    )
  }

  /** Admins remove anyone's; members only their own. */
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
