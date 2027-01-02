import { BadRequestException, Body, ConflictException, Controller, Delete, Header, HttpCode, Injectable, NotFoundException, Param, Post } from '@nestjs/common'
import type { AuthUser, CreatedApiKey, ExternalContent } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator'
import { CurrentUser, Roles } from '../auth/decorators'
import { today } from '../calendar/rules'
import { isRealDay } from '../common/days'
import { lockApiKeys } from '../common/locks'
import { createOnce } from '../common/once'
import { tooLong, trim } from '../common/requests'
import { ONE_LINE } from '../people/custom-fields'
import { PrismaService } from '../prisma/prisma.service'
import { adminAudience, Concerns } from '../realtime/audience'
import { CONTENTS, KEYS_MAX, NAME_MAX, newKey, toApiKey } from './rules'

export class CreateApiKeyDto {
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Donnez un nom à la clé.' }) @MaxLength(NAME_MAX, { message: tooLong }) @Matches(ONE_LINE) name: string
  @IsArray() @ArrayMinSize(1, { message: 'Choisissez au moins un contenu.' }) @ArrayMaxSize(CONTENTS.length) @ArrayUnique() @IsIn(CONTENTS, { each: true }) contents: ExternalContent[]
  /** Last day the key works. Absent: no end. */
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Date de fin invalide.' }) endDate?: string
}

@Injectable()
export class ApiKeysService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The only answer that ever holds the key. Sent again after a lost answer, it gives the key's line without the key:
   * keeping the key to show it twice, or replacing it, would be worse than asking to remove it and create another.
   */
  create(user: AuthUser, dto: CreateApiKeyDto): Promise<CreatedApiKey> {
    const { endDate, contents, ...rest } = dto
    if (endDate && !isRealDay(endDate)) throw new BadRequestException('Date de fin invalide.')
    return createOnce<CreatedApiKey, CreateApiKeyDto>(
      this.prisma,
      { user, kind: 'apiKey', request: dto },
      async (tx) => {
        if (endDate && endDate < today()) throw new BadRequestException('La date de fin est déjà passée.')
        await lockApiKeys(tx)
        if ((await tx.apiKey.count()) >= KEYS_MAX) throw new ConflictException(`${KEYS_MAX} clés au plus. Retirez d’abord celles qui ne servent plus.`)
        const { secret, columns } = newKey()
        const row = await tx.apiKey.create({ data: { ...rest, ...columns, contents: CONTENTS.filter((c) => contents.includes(c)), endDate: endDate ? new Date(endDate) : null } })
        return { apiKey: toApiKey(row), secret }
      },
      async (tx, id) => {
        const row = await tx.apiKey.findUnique({ where: { id } })
        return row && { apiKey: toApiKey(row) }
      },
    )
  }

  /** Erased: the next request with this key is refused. */
  async remove(id: string): Promise<void> {
    const { count } = await this.prisma.apiKey.deleteMany({ where: { id } })
    if (!count) throw new NotFoundException('Clé introuvable : elle a déjà été retirée.')
  }
}

/** Super-admins only, never delegated. The list is in /bootstrap. */
@Roles('admin')
@Controller('api-keys')
export class ApiKeysController {
  constructor(private readonly service: ApiKeysService) {}

  @Concerns(adminAudience)
  @Post()
  @Header('Cache-Control', 'no-store')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateApiKeyDto) {
    return this.service.create(user, dto)
  }

  @Concerns(adminAudience)
  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.service.remove(id)
  }
}
