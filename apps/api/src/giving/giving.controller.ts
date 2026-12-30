import { Body, Controller, Injectable, Module, Post } from '@nestjs/common'
import type { AuthUser } from '@rassemble/shared'
import { IsBoolean, IsIn, IsNumber, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator'
import { CurrentUser, Delegate, Roles } from '../auth/decorators'
import { Clearable } from '../common/clearable'
import { toDonation } from '../common/mappers'
import { createOnce } from '../common/once'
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
}

@Module({ controllers: [GivingController], providers: [GivingService] })
export class GivingModule {}
