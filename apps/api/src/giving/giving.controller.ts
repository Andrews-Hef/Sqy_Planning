import { Body, Controller, Injectable, Module, Post } from '@nestjs/common'
import { IsBoolean, IsIn, IsNumber, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator'
import { Roles } from '../auth/decorators'
import { Clearable } from '../common/clearable'
import { toDonation } from '../common/mappers'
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
   * Gift recorded by an admin (cash, cheque, transfer…): nothing is charged,
   * the date is set by the server. Members give through the SumUp link.
   */
  async create(dto: CreateDonationDto) {
    const personId = dto.personId || null
    const donation = await this.prisma.donation.create({ data: { ...dto, personId, date: new Date() } })
    return toDonation(donation)
  }
}

@Controller('donations')
export class GivingController {
  constructor(private readonly service: GivingService) {}

  /** Admins only: members cannot record a gift without paying. */
  @Roles('admin')
  @Post()
  create(@Body() dto: CreateDonationDto) {
    return this.service.create(dto)
  }
}

@Module({ controllers: [GivingController], providers: [GivingService] })
export class GivingModule {}
