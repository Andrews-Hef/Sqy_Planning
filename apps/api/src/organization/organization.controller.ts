import { Body, Controller, Get, Injectable, Module, Patch } from '@nestjs/common'
import type { Organization, PublicOrganization } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { IsEmail, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator'
import { Public, Roles } from '../auth/decorators'
import { lockRow } from '../common/locks'
import { replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { trim } from '../common/requests'
import { IsWebLink } from '../common/web-link'
import type * as db from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { PublicPageController, PublicPageService } from './public-page.controller'

export class UpdateOrganizationDto {
  @IsOptional() @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le nom de l’église est obligatoire.' }) @MaxLength(120) name?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) city?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) sunsetCity?: string
  @IsOptional() @Transform(trim) @ValidateIf((_, v) => v !== '') @IsEmail({}, { message: 'Adresse e-mail invalide.' }) email?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) phone?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) website?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(300) address?: string
  /** SumUp payment link: https only (no javascript:, no http://), or empty to turn online giving off. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  @ValidateIf((_, v) => v !== '')
  @IsWebLink('https')
  donationUrl?: string
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

export const toOrganization = (o: db.Organization): Organization => ({
  name: o.name,
  city: o.city,
  email: o.email,
  phone: o.phone,
  website: o.website,
  address: o.address,
  donationUrl: o.donationUrl,
  sunsetCity: o.sunsetCity,
})

@Injectable()
export class OrganizationService {
  constructor(private readonly prisma: PrismaService) {}

  /** The single row is created by the migration; upsert only guards against a manual delete. Read first: this runs with every /bootstrap. */
  async get(): Promise<Organization> {
    const where = { id: 1 }
    return toOrganization((await this.prisma.organization.findUnique({ where })) ?? (await this.prisma.organization.upsert({ where, create: where, update: {} })))
  }

  async update(dto: UpdateOrganizationDto): Promise<Organization> {
    const { previous: _previous, ...data } = dto
    return this.prisma.$transaction(async (tx) => {
      await lockRow(tx, 'organization', 1)
      const current = await tx.organization.findUnique({ where: { id: 1 } })
      if (current && checkPrevious(dto, toOrganization(current))) return replayed(toOrganization(current))
      return toOrganization(await tx.organization.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data }))
    })
  }
}

@Controller('organization')
export class OrganizationController {
  constructor(private readonly service: OrganizationService) {}

  /** Shown on the login page, before anyone signs in: name and city only (never the donation link). */
  @Public()
  @Get()
  async get(): Promise<PublicOrganization> {
    const { name, city } = await this.service.get()
    return { name, city }
  }

  @Roles('admin')
  @Patch()
  update(@Body() dto: UpdateOrganizationDto) {
    return this.service.update(dto)
  }
}

@Module({ controllers: [OrganizationController, PublicPageController], providers: [OrganizationService, PublicPageService], exports: [OrganizationService] })
export class OrganizationModule {}
