import { isDeepStrictEqual } from 'node:util'
import { Body, ConflictException, Controller, Delete, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { PartialType } from '@nestjs/swagger'
import type { AccessRole, AuthUser, RolePermission } from '@rassemble/shared'
import { Transform, Type } from 'class-transformer'
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateNested } from 'class-validator'
import { CurrentUser, Roles } from '../auth/decorators'
import { lockAccessRoles, lockRoleAccounts } from '../common/locks'
import { createOnce, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { trim } from '../common/requests'
import { ONE_LINE } from '../people/custom-fields'
import { PrismaService } from '../prisma/prisma.service'
import { PERMISSIONS, toAccessRole } from './rules'

class AccessRoleFieldsDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(100) @Matches(ONE_LINE) name: string
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(PERMISSIONS.length) @ArrayUnique() @IsIn(PERMISSIONS, { each: true }) permissions: RolePermission[]
}

export class CreateAccessRoleDto extends AccessRoleFieldsDto {
  @IsOptional() @IsUUID() id?: string
}

class PreviousAccessRoleDto extends PartialType(AccessRoleFieldsDto) {}

export class UpdateAccessRoleDto extends PartialType(AccessRoleFieldsDto) {
  @IsOptional() @IsObject() @ValidateNested() @Type(() => PreviousAccessRoleDto) previous?: PreviousAccessRoleDto
}

const NOT_FOUND = 'Rôle introuvable'

@Injectable()
export class AccessRolesService {
  constructor(private readonly prisma: PrismaService) {}

  create(user: AuthUser, dto: CreateAccessRoleDto): Promise<AccessRole> {
    return createOnce(
      this.prisma,
      { user, kind: 'accessRole', request: dto },
      async (tx) => {
        await lockAccessRoles(tx)
        return toAccessRole(await tx.accessRole.create({ data: { ...dto, permissions: [...dto.permissions].sort() } }))
      },
      async (tx, id) => {
        const row = await tx.accessRole.findUnique({ where: { id } })
        return row && toAccessRole(row)
      },
    )
  }

  /** While this role changes, nobody can assign it or edit the list of roles of an account. */
  update(id: string, dto: UpdateAccessRoleDto): Promise<AccessRole> {
    const permissions = dto.permissions && [...dto.permissions].sort()
    const previous = dto.previous && {
      ...(dto.previous.name !== undefined && { name: dto.previous.name }),
      ...(dto.previous.permissions !== undefined && { permissions: [...dto.previous.permissions].sort() }),
    }
    const sent = { name: dto.name, permissions, previous }
    return this.prisma.$transaction(async (tx) => {
      await lockAccessRoles(tx)
      const row = await tx.accessRole.findUnique({ where: { id } })
      if (!row) throw new NotFoundException(NOT_FOUND)
      if (checkPrevious(sent, toAccessRole(row))) return replayed(toAccessRole(row))
      if (permissions && !isDeepStrictEqual(permissions, [...row.permissions].sort())) {
        // A permission change invalidates every session of every account holding the role.
        await lockRoleAccounts(tx, id)
        await tx.user.updateMany({ where: { accessRoles: { some: { id } } }, data: { tokenVersion: { increment: 1 } } })
      }
      return toAccessRole(await tx.accessRole.update({ where: { id }, data: { name: dto.name, permissions } }))
    })
  }

  async remove(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockAccessRoles(tx)
      const role = await tx.accessRole.findUnique({ where: { id }, select: { _count: { select: { users: true } } } })
      if (!role) throw new NotFoundException(NOT_FOUND)
      if (role._count.users) throw new ConflictException('Ce rôle est encore attribué à un ou plusieurs comptes. Retirez-le de ces comptes avant de le supprimer.')
      await tx.accessRole.delete({ where: { id } })
    })
  }
}

@Roles('admin')
@Controller('access-roles')
export class AccessRolesController {
  constructor(private readonly service: AccessRolesService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAccessRoleDto) {
    return this.service.create(user, dto)
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateAccessRoleDto) {
    return this.service.update(id, dto)
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.service.remove(id)
  }
}

@Module({ controllers: [AccessRolesController], providers: [AccessRolesService] })
export class AccessRolesModule {}
