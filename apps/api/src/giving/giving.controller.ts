import { Body, Controller, Injectable, Module, Post } from '@nestjs/common'
import type { AuthUser } from '@rassemble/shared'
import { IsBoolean, IsIn, IsNumber, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator'
import { CurrentUser, isAdmin } from '../auth/decorators'
import { toDonation } from '../common/mappers'
import { PrismaService } from '../prisma/prisma.service'

const FUNDS = ['offrandes', 'missions', 'batiment', 'solidarite', 'cotisation'] as const
const METHODS = ['carte', 'virement', 'cheque', 'especes'] as const

class CreateDonationDto {
  @IsOptional() @IsUUID() id?: string
  /** Admins only: whose gift it is (omit for anonymous). Ignored for members. */
  @IsOptional() @IsString() personId?: string
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(1) @Max(100_000) amount: number
  @IsIn(FUNDS) fund: (typeof FUNDS)[number]
  @IsIn(METHODS) method: (typeof METHODS)[number]
  @IsBoolean() recurring: boolean
}

@Injectable()
export class GivingService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Simulated gift: recorded, nothing is charged. Members always give in
   * their own name; the date is set by the server.
   */
  async create(user: AuthUser, dto: CreateDonationDto) {
    const personId = isAdmin(user) ? dto.personId || null : user.personId
    const donation = await this.prisma.donation.create({ data: { ...dto, personId, date: new Date() } })
    return toDonation(donation)
  }
}

@Controller('donations')
export class GivingController {
  constructor(private readonly service: GivingService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateDonationDto) {
    return this.service.create(user, dto)
  }
}

@Module({ controllers: [GivingController], providers: [GivingService] })
export class GivingModule {}
