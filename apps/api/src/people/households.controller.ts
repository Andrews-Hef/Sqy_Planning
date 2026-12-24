import { Body, ConflictException, Controller, Delete, HttpCode, Injectable, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { PartialType, PickType } from '@nestjs/swagger'
import type { AuthUser } from '@rassemble/shared'
import { Transform, Type } from 'class-transformer'
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, MaxLength, ValidateNested } from 'class-validator'
import { CurrentUser, Roles } from '../auth/decorators'
import { holdPeople, lockHousehold } from '../common/locks'
import { HOUSEHOLD_INCLUDE, toHousehold } from '../common/mappers'
import { createOnce, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { trim } from '../common/requests'
import { updated } from '../common/updated'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'

const HOUSEHOLD_ROLES = ['adulte', 'enfant'] as const

export class HouseholdMemberDto {
  @IsString() @IsNotEmpty() personId: string
  @IsIn(HOUSEHOLD_ROLES, { message: 'Le rôle doit être adulte ou enfant.' }) role: (typeof HOUSEHOLD_ROLES)[number]
}

export class AddHouseholdMembersDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Choisissez au moins une personne.' })
  @ArrayMaxSize(50)
  @ArrayUnique((m: HouseholdMemberDto) => m?.personId, { message: 'Une personne ne peut figurer qu’une fois dans un foyer.' })
  @ValidateNested({ each: true })
  @Type(() => HouseholdMemberDto)
  members: HouseholdMemberDto[]
}

export class CreateHouseholdDto extends AddHouseholdMembersDto {
  /** Optional client-generated id (optimistic UI). */
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le nom du foyer est obligatoire.' }) @MaxLength(80, { message: 'Le nom du foyer est trop long (80 caractères au plus).' }) name: string
}

export class UpdateHouseholdDto extends PartialType(PickType(CreateHouseholdDto, ['name'] as const)) {
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

export class UpdateHouseholdMemberDto {
  @IsIn(HOUSEHOLD_ROLES, { message: 'Le rôle doit être adulte ou enfant.' }) role: (typeof HOUSEHOLD_ROLES)[number]
}

export const removeIfEmpty = (tx: Prisma.TransactionClient, id: string) => tx.household.deleteMany({ where: { id, members: { none: {} } } })

const NOT_FOUND = 'Foyer introuvable'

/** The database allows one household per person: says who already has one, and which. For people held by holdPeople. */
function checkFree(taken: Prisma.HouseholdMemberGetPayload<{ include: typeof TAKEN_INCLUDE }>[], householdId?: string) {
  const [first] = taken
  if (!first) return
  const where = first.householdId === householdId ? 'de ce foyer' : `d’un autre foyer (« ${first.household.name} »)`
  throw new ConflictException(`Rien n’a été enregistré : ${first.person.firstName} ${first.person.lastName} fait déjà partie ${where}.`)
}

const TAKEN_INCLUDE = { person: { select: { firstName: true, lastName: true } }, household: { select: { name: true } } } as const

async function membersAmong(tx: Prisma.TransactionClient, members: HouseholdMemberDto[]) {
  const rows = await tx.householdMember.findMany({ where: { personId: { in: members.map((m) => m.personId) } }, include: TAKEN_INCLUDE, orderBy: { personId: 'asc' } })
  // No household: just deleted (common/snapshot.ts), these people are free.
  return rows.filter((m) => m.household)
}

/** Links fiches together. Never deletes a fiche. */
@Injectable()
export class HouseholdsService {
  constructor(private readonly prisma: PrismaService) {}

  create(user: AuthUser, dto: CreateHouseholdDto) {
    const { id, name, members } = dto
    const create = async (tx: Prisma.TransactionClient) => {
      await holdPeople(tx, members.map((m) => m.personId))
      checkFree(await membersAmong(tx, members))
      return toHousehold(await tx.household.create({ data: { id, name, members: { create: members.map(({ personId, role }) => ({ personId, role })) } }, include: HOUSEHOLD_INCLUDE }))
    }
    return createOnce(this.prisma, { user, kind: 'household', request: dto }, create, async (tx, id) => {
      const household = await tx.household.findUnique({ where: { id }, include: HOUSEHOLD_INCLUDE })
      return household && toHousehold(household)
    })
  }

  async rename(id: string, dto: UpdateHouseholdDto) {
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockHousehold(tx, id))) throw new NotFoundException(NOT_FOUND)
      const current = toHousehold(await tx.household.findUniqueOrThrow({ where: { id }, include: HOUSEHOLD_INCLUDE }))
      if (checkPrevious(dto, current)) return replayed(current)
      return toHousehold(updated(await tx.household.update({ where: { id }, data: { name: dto.name }, include: HOUSEHOLD_INCLUDE })))
    })
  }

  /** Deletes the household and its links; the fiches stay. */
  async remove(id: string) {
    const { count } = await this.prisma.household.deleteMany({ where: { id } })
    if (!count) throw new NotFoundException(NOT_FOUND)
  }

  async addMembers(id: string, { members }: AddHouseholdMembersDto) {
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockHousehold(tx, id))) throw new NotFoundException(NOT_FOUND)
      await holdPeople(tx, members.map((m) => m.personId))
      const taken = await membersAmong(tx, members)
      const added = members.every((m) => taken.some((t) => t.householdId === id && t.personId === m.personId && t.role === m.role))
      if (!added) {
        checkFree(taken, id)
        await tx.householdMember.createMany({ data: members.map(({ personId, role }) => ({ householdId: id, personId, role })) })
      }
      const household = toHousehold(await tx.household.findUniqueOrThrow({ where: { id }, include: HOUSEHOLD_INCLUDE }))
      return added ? replayed(household) : household
    })
  }

  async setRole(id: string, personId: string, { role }: UpdateHouseholdMemberDto) {
    const { count } = await this.prisma.householdMember.updateMany({ where: { householdId: id, personId, role: { not: role } }, data: { role } })
    const row = await this.prisma.household.findUnique({ where: { id }, include: HOUSEHOLD_INCLUDE })
    if (!row?.members.some((m) => m.personId === personId)) throw new NotFoundException('Cette personne ne fait pas partie du foyer.')
    return count ? toHousehold(row) : replayed(toHousehold(row))
  }

  /** The last member to leave takes the household with them. */
  async removeMember(id: string, personId: string) {
    await this.prisma.$transaction(async (tx) => {
      if (!(await lockHousehold(tx, id))) throw new NotFoundException(NOT_FOUND)
      const { count } = await tx.householdMember.deleteMany({ where: { householdId: id, personId } })
      if (!count) throw new NotFoundException('Cette personne ne fait pas partie du foyer.')
      await removeIfEmpty(tx, id)
    })
  }
}

@Roles('admin')
@Controller('households')
export class HouseholdsController {
  constructor(private readonly service: HouseholdsService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateHouseholdDto) {
    return this.service.create(user, dto)
  }

  @Patch(':id')
  rename(@Param('id') id: string, @Body() dto: UpdateHouseholdDto) {
    return this.service.rename(id, dto)
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.service.remove(id)
  }

  @Post(':id/members')
  addMembers(@Param('id') id: string, @Body() dto: AddHouseholdMembersDto) {
    return this.service.addMembers(id, dto)
  }

  @Patch(':id/members/:personId')
  setRole(@Param('id') id: string, @Param('personId') personId: string, @Body() dto: UpdateHouseholdMemberDto) {
    return this.service.setRole(id, personId, dto)
  }

  @Delete(':id/members/:personId')
  @HttpCode(204)
  removeMember(@Param('id') id: string, @Param('personId') personId: string) {
    return this.service.removeMember(id, personId)
  }
}
