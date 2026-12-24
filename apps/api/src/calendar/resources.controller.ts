import { Body, Controller, Delete, HttpCode, Injectable, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { PartialType } from '@nestjs/swagger'
import type { AuthUser } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { IsIn, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator'
import { CurrentUser, Delegate, Roles } from '../auth/decorators'
import { Clearable } from '../common/clearable'
import { lockBookings, lockRow } from '../common/locks'
import { toResource } from '../common/mappers'
import { createOnce, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { trim } from '../common/requests'
import { PrismaService } from '../prisma/prisma.service'

export class CreateResourceDto {
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le nom est obligatoire.' }) @MaxLength(80) name: string
  @IsIn(['room', 'equipment']) kind: 'room' | 'equipment'
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) description?: string
  /** Rooms: how many people fit; null clears it. */
  @Clearable() @IsInt() @Min(1) @Max(100_000) capacity?: number | null
  /** Equipment: number of units. Ignored (1) for rooms. */
  @IsOptional() @IsInt() @Min(1) @Max(10_000) quantity?: number
}

class UpdateResourceDto extends PartialType(CreateResourceDto) {
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

@Injectable()
export class ResourcesService {
  constructor(private readonly prisma: PrismaService) {}

  create(user: AuthUser, dto: CreateResourceDto) {
    const data = {
      id: dto.id,
      name: dto.name,
      kind: dto.kind,
      description: dto.description ?? '',
      capacity: dto.kind === 'room' ? (dto.capacity ?? null) : null,
      quantity: dto.kind === 'room' ? 1 : (dto.quantity ?? 1),
    }
    return createOnce(
      this.prisma,
      { user, kind: 'resource', request: dto },
      async (tx) => toResource(await tx.resource.create({ data })),
      async (tx, id) => {
        const row = await tx.resource.findUnique({ where: { id } })
        return row && toResource(row)
      },
    )
  }

  async update(id: string, dto: UpdateResourceDto) {
    return this.prisma.$transaction(async (tx) => {
      await lockRow(tx, 'resources', id)
      const current = await tx.resource.findUnique({ where: { id } })
      if (!current) throw new NotFoundException('Salle ou matériel introuvable')
      if (checkPrevious(dto, toResource(current))) return replayed(toResource(current))
      const kind = dto.kind ?? current.kind
      const row = await tx.resource.update({
        where: { id },
        data: {
          name: dto.name,
          kind: dto.kind,
          description: dto.description,
          ...(kind === 'room' ? { quantity: 1, ...(dto.capacity !== undefined && { capacity: dto.capacity }) } : { capacity: null, quantity: dto.quantity }),
        },
      })
      return toResource(row)
    })
  }

  /** Also removes the resource from every event that booked it. */
  async remove(id: string) {
    await this.prisma.$transaction(async (tx) => {
      await lockBookings(tx)
      const { count } = await tx.resource.deleteMany({ where: { id } })
      if (!count) throw new NotFoundException('Salle ou matériel introuvable')
    })
  }
}

@Roles('admin')
@Delegate('events')
@Controller('resources')
export class ResourcesController {
  constructor(private readonly service: ResourcesService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateResourceDto) {
    return this.service.create(user, dto)
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateResourceDto) {
    return this.service.update(id, dto)
  }

  @Delete(':id') @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.service.remove(id)
  }
}
