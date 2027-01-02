import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { PartialType } from '@nestjs/swagger'
import type { AuthUser, CustomCriterion, ListCriteria, PersonListResult } from '@rassemble/shared'
import { Transform, Type } from 'class-transformer'
import { ArrayMaxSize, ArrayUnique, Equals, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator'
import { CurrentUser, Roles } from '../auth/decorators'
import { today } from '../calendar/rules'
import { holdChoices, lockRow } from '../common/locks'
import { toPerson, toPersonList } from '../common/mappers'
import { createOnce, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { tooLong, trim } from '../common/requests'
import type { Prisma } from '../generated/prisma/client'
import { snapshot } from '../common/snapshot'
import { listChoices } from '../list-choices/choices'
import { CHOICE_ID } from '../list-choices/rules'
import { PrismaService } from '../prisma/prisma.service'
import { customColumns, FIELDS_MAX, OPTIONS_MAX, TEXT_MAX, toCustomValue } from './custom-fields'
import { listFields, loadCustomData } from './custom-values'
import { peopleCsv } from './import'
import { exportedHouseholds } from './import-households'
import { cleanCriteria, criteriaRefusal, listProblems, selectPeople, type ListTargets } from './lists'

const DAY = /^\d{4}-\d{2}-\d{2}$/
const AGE_MAX = 130
const CONTACT_FIELDS = ['email', 'phone', 'address'] as const

class TagsCriterionDto {
  @IsArray() @ArrayMaxSize(50) @ArrayUnique() @IsString({ each: true }) values: string[]
  @IsIn(['all', 'any']) match: 'all' | 'any'
}

class AgeCriterionDto {
  @IsOptional() @IsInt() @Min(0) @Max(AGE_MAX) min?: number
  @IsOptional() @IsInt() @Min(0) @Max(AGE_MAX) max?: number
}

class JoinedCriterionDto {
  @IsOptional() @Matches(DAY) @IsDateString({ strict: true }) from?: string
  @IsOptional() @Matches(DAY) @IsDateString({ strict: true }) to?: string
}

/** Which conditions go with which type of field is checked in lists.ts. */
export class CustomCriterionDto implements CustomCriterion {
  @IsString() @Matches(/^[\w-]{1,64}$/) fieldId: string
  @IsOptional() @Equals(true) empty?: true
  @IsOptional() @Transform(trim) @IsString() @MaxLength(TEXT_MAX) contains?: string
  @IsOptional() @Matches(DAY) @IsDateString({ strict: true }) from?: string
  @IsOptional() @Matches(DAY) @IsDateString({ strict: true }) to?: string
  @IsOptional() @IsBoolean() flag?: boolean
  @IsOptional() @IsArray() @ArrayMaxSize(OPTIONS_MAX) @ArrayUnique() @IsString({ each: true }) @MaxLength(64, { each: true }) options?: string[]
}

/** Any other field is refused by the validation pipe: no list on the notes or the gifts. */
export class ListCriteriaDto implements ListCriteria {
  @IsOptional() @Matches(CHOICE_ID) status?: string
  @IsOptional() @IsObject() @ValidateNested() @Type(() => TagsCriterionDto) tags?: TagsCriterionDto
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) city?: string
  @IsOptional() @IsString() @MaxLength(64) groupId?: string
  @IsOptional() @IsString() @MaxLength(64) teamId?: string
  @IsOptional() @IsObject() @ValidateNested() @Type(() => AgeCriterionDto) age?: AgeCriterionDto
  @IsOptional() @IsObject() @ValidateNested() @Type(() => JoinedCriterionDto) joined?: JoinedCriterionDto
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(CONTACT_FIELDS, { each: true }) missing?: (typeof CONTACT_FIELDS)[number][]
  @IsOptional() @IsBoolean() household?: boolean
  @IsOptional() @IsArray() @ArrayMaxSize(FIELDS_MAX) @ArrayUnique((c?: CustomCriterionDto) => c?.fieldId) @ValidateNested({ each: true }) @Type(() => CustomCriterionDto) custom?: CustomCriterionDto[]
}

export class SavePersonListDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le nom de la liste est obligatoire.' }) @MaxLength(80, { message: tooLong }) name: string
  @IsObject() @ValidateNested() @Type(() => ListCriteriaDto) criteria: ListCriteriaDto
}

export class UpdatePersonListDto extends PartialType(SavePersonListDto) {
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

export class CreatePersonListDto extends SavePersonListDto {
  /** Optional client-generated id. */
  @IsOptional() @IsUUID() id?: string
}

type Tx = Prisma.TransactionClient

/** Lists of fiches. Only the criteria are stored: the people are found again each time. */
@Injectable()
export class PersonListsService {
  constructor(private readonly prisma: PrismaService) {}

  create(user: AuthUser, dto: CreatePersonListDto) {
    const { id, name, criteria } = dto
    return createOnce(
      this.prisma,
      { user, kind: 'personList', request: dto },
      async (tx) => {
        await holdChoices(tx, 'statuses')
        return toPersonList(await tx.personList.create({ data: { id, name, criteria: await this.criteria(criteria, tx) } }))
      },
      async (tx, id) => {
        const row = await tx.personList.findUnique({ where: { id } })
        return row && toPersonList(row)
      },
    )
  }

  /** The criteria are replaced all together: they only mean something as a whole. */
  update(id: string, dto: UpdatePersonListDto) {
    return this.prisma.$transaction(async (tx) => {
      await holdChoices(tx, 'statuses')
      await lockRow(tx, 'person_lists', id)
      const current = await this.find(id, tx)
      if (checkPrevious(dto, current)) return replayed(current)
      return toPersonList(await tx.personList.update({ where: { id }, data: { name: dto.name, ...(dto.criteria && { criteria: await this.criteria(dto.criteria, tx) }) } }))
    })
  }

  async remove(id: string) {
    const { count } = await this.prisma.personList.deleteMany({ where: { id } })
    if (!count) throw new NotFoundException('Liste introuvable')
  }

  async people(id: string): Promise<PersonListResult> {
    const { people, problems } = await snapshot(this.prisma, (tx) => this.open(tx, id))
    return { personIds: people.map((p) => p.id), problems }
  }

  /** Same file as the export of the whole directory. Refused rather than empty when the list cannot be worked out. */
  exportCsv(id: string): Promise<string> {
    return snapshot(this.prisma, async (tx) => {
      const { people, problems } = await this.open(tx, id)
      if (problems.length) throw new ConflictException(problems.join(' '))
      return peopleCsv(people, await listChoices(tx, 'statuses'), customColumns(await loadCustomData(tx)), await exportedHouseholds(tx, people.map((p) => p.id)))
    })
  }

  /**
   * To call in a snapshot. Otherwise a field deleted between two reads would still exist, but without its values:
   * a list of the fiches where it is empty would let everyone in.
   */
  private async open(tx: Tx, id: string) {
    const { criteria } = await this.find(id, tx)
    const targets = await this.targets(criteria, tx)
    const problems = listProblems(criteria, targets)
    if (problems.length) return { people: [], problems }

    const people = await tx.person.findMany({ orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }] })
    const housed = criteria.household === undefined ? [] : await tx.householdMember.findMany({ select: { personId: true } })
    const values = criteria.custom ? await tx.customValue.findMany({ where: { fieldId: { in: criteria.custom.map((c) => c.fieldId) } } }) : []
    const cellKey = (personId: string, fieldId: string) => `${personId}|${fieldId}`
    const byCell = new Map(values.map((v) => [cellKey(v.personId, v.fieldId), toCustomValue(v)]))
    const ctx = {
      ...targets,
      today: today(),
      housedIds: new Set(housed.map((h) => h.personId)),
      customValue: (personId: string, fieldId: string) => byCell.get(cellKey(personId, fieldId)),
    }
    return { people: selectPeople(people.map(toPerson), criteria, ctx), problems }
  }

  private async find(id: string, tx: Tx) {
    const list = await tx.personList.findUnique({ where: { id } })
    if (!list) throw new NotFoundException('Liste introuvable')
    return toPersonList(list)
  }

  /** The group and team named by the criteria, null when there is none or when it was deleted; the statuses and custom fields that still exist. */
  private async targets({ status, groupId, teamId, custom }: ListCriteria, tx: Tx): Promise<ListTargets> {
    const group = groupId ? await tx.group.findUnique({ where: { id: groupId }, select: { members: { select: { personId: true } } } }) : null
    const team = teamId ? await tx.team.findUnique({ where: { id: teamId }, select: { tag: true, leaderId: true } }) : null
    return { group: group && { memberIds: new Set(group.members.map((m) => m.personId)) }, team, statuses: status ? await listChoices(tx, 'statuses') : [], fields: custom ? await listFields(tx) : [] }
  }

  /** The criteria to store, once checked. */
  private async criteria(sent: ListCriteria, tx: Tx) {
    const criteria = cleanCriteria(sent)
    const refusal = criteriaRefusal(criteria)
    if (refusal) throw new BadRequestException(refusal)
    const problems = listProblems(criteria, await this.targets(criteria, tx))
    if (problems.length) throw new BadRequestException(problems)
    return criteria as Prisma.InputJsonObject
  }
}

@Roles('admin')
@Controller('person-lists')
export class PersonListsController {
  constructor(private readonly service: PersonListsService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreatePersonListDto) {
    return this.service.create(user, dto)
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdatePersonListDto) {
    return this.service.update(id, dto)
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.service.remove(id)
  }

  /** Who is in the list right now. A GET: a write would make every open screen reload. */
  @Get(':id/people')
  people(@Param('id') id: string) {
    return this.service.people(id)
  }
}
