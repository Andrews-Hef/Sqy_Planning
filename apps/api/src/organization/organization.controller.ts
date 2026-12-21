import { Body, Controller, Get, Injectable, Module, Patch } from '@nestjs/common'
import type { Organization, PublicOrganization } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { IsEmail, IsNotEmpty, IsOptional, IsString, IsUrl, MaxLength, ValidateIf } from 'class-validator'
import { Public, Roles } from '../auth/decorators'
import type * as db from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { PublicPageController, PublicPageService } from './public-page.controller'

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value)

export class UpdateOrganizationDto {
  @IsOptional() @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le nom de l’église est obligatoire.' }) @MaxLength(120) name?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) city?: string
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
  @IsUrl({ protocols: ['https'], require_protocol: true, require_tld: true }, { message: 'Le lien de don doit être une adresse https://.' })
  donationUrl?: string
}

export const toOrganization = (o: db.Organization): Organization => ({
  name: o.name,
  city: o.city,
  email: o.email,
  phone: o.phone,
  website: o.website,
  address: o.address,
  donationUrl: o.donationUrl,
})

@Injectable()
export class OrganizationService {
  constructor(private readonly prisma: PrismaService) {}

  /** The single row is created by the migration; upsert only guards against a manual delete. */
  async get(): Promise<Organization> {
    return toOrganization(await this.prisma.organization.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} }))
  }

  async update(dto: UpdateOrganizationDto): Promise<Organization> {
    return toOrganization(await this.prisma.organization.upsert({ where: { id: 1 }, create: { id: 1, ...dto }, update: dto }))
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
