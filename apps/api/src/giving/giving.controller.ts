import { Body, Controller, Delete, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { OmitType, PartialType } from '@nestjs/swagger'
import type { AuthUser } from '@rassemble/shared'
import { IsBoolean, IsIn, IsNumber, IsObject, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator'
import { CurrentUser, Delegate, Roles } from '../auth/decorators'
import { Clearable } from '../common/clearable'
import { holdPeople, lockRow } from '../common/locks'
import { toDonation } from '../common/mappers'
import { createOnce, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { PrismaService } from '../prisma/prisma.service'

const FUNDS = ['offrandes', 'missions', 'batiment', 'solidarite', 'cotisation'] as const
const METHODS = ['carte', 'virement', 'cheque', 'especes'] as const

class CreateDonationDto {
  @IsOptional() @IsUUID() id?: string
  /** Whose gift it is (omit for anonymous). */
  @Clearable() @IsString() personId?: string | null
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(1) @Max(100_000) amount: number
  @IsIn(FUNDS) fund: (typeof FUNDS)[number]
  @IsIn(METHODS) method: (typeof METHODS)[number]
  @IsBoolean() recurring: boolean
}

/** The date stays the one of the record. */
class UpdateDonationDto extends PartialType(OmitType(CreateDonationDto, ['id'] as const)) {
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

const NOT_FOUND = 'Don introuvable'

@Injectable()
export class GivingService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Gift recorded by hand (cash, cheque, transfer…): nothing is charged,
   * the date is set by the server. Members give through the SumUp link.
   */
  create(user: AuthUser, dto: CreateDonationDto) {
    const personId = dto.personId || null
    return createOnce(
      this.prisma,
      { user, kind: 'donation', request: dto },
      async (tx) => toDonation(await tx.donation.create({ data: { ...dto, personId, date: new Date() } })),
      async (tx, id) => {
        const row = await tx.donation.findUnique({ where: { id } })
        return row && toDonation(row)
      },
    )
  }

  /** To correct a typing mistake. */
  update(id: string, dto: UpdateDonationDto) {
    const { previous: _previous, personId, ...rest } = dto
    return this.prisma.$transaction(async (tx) => {
      if (personId) await holdPeople(tx, [personId])
      await lockRow(tx, 'donations', id)
      const current = await tx.donation.findUnique({ where: { id } })
      if (!current) throw new NotFoundException(NOT_FOUND)
      if (checkPrevious(dto, toDonation(current))) return replayed(toDonation(current))
      return toDonation(await tx.donation.update({ where: { id }, data: { ...rest, ...(personId !== undefined && { personId: personId || null }) } }))
    })
  }

  async remove(id: string) {
    const { count } = await this.prisma.donation.deleteMany({ where: { id } })
    if (!count) throw new NotFoundException(NOT_FOUND)
  }
}

@Controller('donations')
export class GivingController {
  constructor(private readonly service: GivingService) {}

  /** Only with the right to see the gifts, admins included: members cannot record a gift without paying. */
  @Roles('admin')
  @Delegate('giving')
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateDonationDto) {
    return this.service.create(user, dto)
  }

  @Roles('admin')
  @Delegate('giving')
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateDonationDto) {
    return this.service.update(id, dto)
  }

  @Roles('admin')
  @Delegate('giving')
  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.service.remove(id)
  }
}

@Module({ controllers: [GivingController], providers: [GivingService] })
export class GivingModule {}
