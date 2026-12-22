import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import type { ListCriteria, PersonListResult } from '@rassemble/shared'
import { Transform, Type } from 'class-transformer'
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator'
import { Roles } from '../auth/decorators'
import { today } from '../calendar/rules'
import { toPerson, toPersonList } from '../common/mappers'
import { tooLong, trim } from '../common/requests'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { customColumns } from './custom-fields'
import { loadCustomData } from './custom-values'
import { peopleCsv } from './import'
import { cleanCriteria, criteriaRefusal, listProblems, selectPeople } from './lists'

const DAY = /^\d{4}-\d{2}-\d{2}$/
const AGE_MAX = 130
const STATUSES = ['membre', 'participant', 'visiteur', 'inactif'] as const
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

/** Any other field is refused by the validation pipe: no list on the notes or the gifts. */
export class ListCriteriaDto implements ListCriteria {
  @IsOptional() @IsIn(STATUSES) status?: (typeof STATUSES)[number]
  @IsOptional() @IsObject() @ValidateNested() @Type(() => TagsCriterionDto) tags?: TagsCriterionDto
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) city?: string
  @IsOptional() @IsString() @MaxLength(64) groupId?: string
  @IsOptional() @IsString() @MaxLength(64) teamId?: string
  @IsOptional() @IsObject() @ValidateNested() @Type(() => AgeCriterionDto) age?: AgeCriterionDto
  @IsOptional() @IsObject() @ValidateNested() @Type(() => JoinedCriterionDto) joined?: JoinedCriterionDto
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(CONTACT_FIELDS, { each: true }) missing?: (typeof CONTACT_FIELDS)[number][]
  @IsOptional() @IsBoolean() household?: boolean
}

export class SavePersonListDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le nom de la liste est obligatoire.' }) @MaxLength(80, { message: tooLong }) name: string
  @IsObject() @ValidateNested() @Type(() => ListCriteriaDto) criteria: ListCriteriaDto
}

export class CreatePersonListDto extends SavePersonListDto {
  /** Optional client-generated id. */
  @IsOptional() @IsUUID() id?: string
}

/** Lists of fiches. Only the criteria are stored: the people are found again each time. */
@Injectable()
export class PersonListsService {
  constructor(private readonly prisma: PrismaService) {}

  async create({ id, ...dto }: CreatePersonListDto) {
    return toPersonList(await this.prisma.personList.create({ data: { id, ...(await this.data(dto)) } }))
  }

  /** Replaces the name and all the criteria. */
  async update(id: string, dto: SavePersonListDto) {
    await this.find(id)
    return toPersonList(await this.prisma.personList.update({ where: { id }, data: await this.data(dto) }))
  }

  async remove(id: string) {
    const { count } = await this.prisma.personList.deleteMany({ where: { id } })
    if (!count) throw new NotFoundException('Liste introuvable')
  }

  async people(id: string): Promise<PersonListResult> {
    const { people, problems } = await this.open(id)
    return { personIds: people.map((p) => p.id), problems }
  }

  /** Same file as the export of the whole directory. Refused rather than empty when the list cannot be worked out. */
  async exportCsv(id: string): Promise<string> {
    const { people, problems } = await this.open(id)
    if (problems.length) throw new ConflictException(problems.join(' '))
    return peopleCsv(people, customColumns(await loadCustomData(this.prisma)))
  }

  private async open(id: string) {
    const { criteria } = await this.find(id)
    const targets = await this.targets(criteria)
    const problems = listProblems(criteria, targets)
    if (problems.length) return { people: [], problems }

    const [people, housed] = await Promise.all([
      this.prisma.person.findMany({ orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }] }),
      criteria.household === undefined ? [] : this.prisma.householdMember.findMany({ select: { personId: true } }),
    ])
    const ctx = { ...targets, today: today(), housedIds: new Set(housed.map((h) => h.personId)) }
    return { people: selectPeople(people.map(toPerson), criteria, ctx), problems }
  }

  private async find(id: string) {
    const list = await this.prisma.personList.findUnique({ where: { id } })
    if (!list) throw new NotFoundException('Liste introuvable')
    return toPersonList(list)
  }

  /** The group and team named by the criteria, null when there is none or when it was deleted. */
  private async targets({ groupId, teamId }: ListCriteria) {
    const [group, team] = await Promise.all([
      groupId ? this.prisma.group.findUnique({ where: { id: groupId }, select: { members: { select: { personId: true } } } }) : null,
      teamId ? this.prisma.team.findUnique({ where: { id: teamId }, select: { tag: true, leaderId: true } }) : null,
    ])
    return { group: group && { memberIds: new Set(group.members.map((m) => m.personId)) }, team }
  }

  private async data(dto: SavePersonListDto) {
    const criteria = cleanCriteria(dto.criteria)
    const refusal = criteriaRefusal(criteria)
    if (refusal) throw new BadRequestException(refusal)
    const problems = listProblems(criteria, await this.targets(criteria))
    if (problems.length) throw new BadRequestException(problems)
    return { name: dto.name, criteria: criteria as Prisma.InputJsonObject }
  }
}

@Roles('admin')
@Controller('person-lists')
export class PersonListsController {
  constructor(private readonly service: PersonListsService) {}

  @Post()
  create(@Body() dto: CreatePersonListDto) {
    return this.service.create(dto)
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: SavePersonListDto) {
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
