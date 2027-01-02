import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { PartialType } from '@nestjs/swagger'
import type { AuthUser } from '@rassemble/shared'
import { Transform, Type } from 'class-transformer'
import { ArrayMaxSize, ArrayUnique, IsArray, IsDateString, IsIn, IsObject, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateNested } from 'class-validator'
import { keepAnAdmin } from '../accounts/accounts.controller'
import { runAutomations } from '../automations/rules'
import { CurrentUser, Delegate, isAdmin, Roles } from '../auth/decorators'
import { CalendarModule } from '../calendar/calendar.controller'
import { RegistrationsService } from '../calendar/registrations.controller'
import { Clearable } from '../common/clearable'
import { checkNewEmail } from '../common/email'
import { holdFields, lockPeople, lockRow } from '../common/locks'
import { toPerson } from '../common/mappers'
import { createOnce, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { trim } from '../common/requests'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { FIELDS_MAX } from './custom-fields'
import { CustomFieldsController, CustomFieldsService, CustomValueDto } from './custom-fields.controller'
import { writeCustomValues } from './custom-values'
import { HouseholdsController, HouseholdsService, removeIfEmpty } from './households.controller'
import { PeopleImportController, PeopleImportService } from './import.controller'
import { PersonListsController, PersonListsService } from './lists.controller'
import { NOTES_MAX } from './merge'
import { checkFiche } from './checks'
import { InactivePeopleController } from './inactive.controller'
import { MergeController, MergeService } from './merge.controller'
import { PersonalDataController, PersonalDataService } from './personal-data.controller'

const STATUSES = ['membre', 'participant', 'visiteur', 'inactif'] as const

class CreatePersonDto {
  /** Optional client-generated id (optimistic UI). */
  @IsOptional() @IsUUID() id?: string
  @IsString() @MinLength(1) @MaxLength(80) firstName: string
  @IsString() @MinLength(1) @MaxLength(80) lastName: string
  /** null: not specified. */
  @Clearable() @IsIn(['F', 'M']) gender?: 'F' | 'M' | null
  /** Checked by checkNewEmail. */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) email?: string
  @IsOptional() @IsString() @MaxLength(40) phone?: string
  @IsOptional() @IsString() @MaxLength(200) address?: string
  @IsOptional() @IsString() @MaxLength(100) city?: string
  @Clearable() @IsDateString() birthdate?: string | null
  @IsIn(STATUSES) status: (typeof STATUSES)[number]
  @IsArray() @IsString({ each: true }) tags: string[]
  @IsDateString() joinedAt: string
  @Clearable() @IsString() @MaxLength(NOTES_MAX) notes?: string | null
  /** Only the custom fields to change; the answer does not repeat them. */
  @IsOptional() @IsArray() @ArrayMaxSize(FIELDS_MAX) @ArrayUnique((v?: CustomValueDto) => v?.fieldId) @ValidateNested({ each: true }) @Type(() => CustomValueDto) customValues?: CustomValueDto[]
}

class UpdatePersonDto extends PartialType(CreatePersonDto) {
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

@Injectable()
export class PeopleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly registrations: RegistrationsService,
  ) {}

  private data(dto: UpdatePersonDto) {
    const { id: _id, previous: _previous, customValues: _values, birthdate, joinedAt, ...rest } = dto
    return {
      ...rest,
      ...(birthdate !== undefined && { birthdate: birthdate ? new Date(birthdate) : null }),
      ...(joinedAt !== undefined && { joinedAt: new Date(joinedAt) }),
    }
  }

  create(user: AuthUser, dto: CreatePersonDto) {
    const { id, birthdate, joinedAt, customValues = [], ...rest } = dto
    if (customValues.length && !isAdmin(user)) throw new ForbiddenException('Seul un administrateur peut modifier les champs personnalisés.')
    checkNewEmail(dto.email)
    checkFiche(dto)
    const create = async (tx: Prisma.TransactionClient) => {
      if (customValues.length) await holdFields(tx)
      const person = await tx.person.create({
        data: { ...rest, id, birthdate: birthdate ? new Date(birthdate) : null, joinedAt: new Date(joinedAt) },
      })
      if (customValues.length) await writeCustomValues(tx, person.id, customValues)
      if (person.status === 'visiteur') await runAutomations(tx, { trigger: 'newVisitor', personId: person.id })
      return toPerson(person)
    }
    return createOnce(this.prisma, { user, kind: 'person', request: dto }, create, async (tx, personId) => {
      const person = await tx.person.findUnique({ where: { id: personId } })
      return person && toPerson(person)
    })
  }

  async update(user: AuthUser, id: string, dto: UpdatePersonDto) {
    const { customValues = [], ...fields } = dto
    if (customValues.length && !isAdmin(user)) throw new ForbiddenException('Seul un administrateur peut modifier les champs personnalisés.')
    return this.prisma.$transaction(async (tx) => {
      if (customValues.length) await holdFields(tx)
      // It cannot be changed, deleted or merged before everything is written.
      await lockRow(tx, 'people', id)
      const current = await tx.person.findUnique({ where: { id } })
      if (!current) throw new NotFoundException('Personne introuvable')
      const same = checkPrevious(fields, toPerson(current))
      checkNewEmail(dto.email, current.email)
      checkFiche(dto, current)
      const person = same ? current : await tx.person.update({ where: { id }, data: this.data(dto) })
      if (current.status !== 'membre' && person.status === 'membre') await runAutomations(tx, { trigger: 'newMember', personId: id })
      const valuesChanged = customValues.length > 0 && (await writeCustomValues(tx, id, customValues))
      return same && !valuesChanged ? replayed(toPerson(person)) : toPerson(person)
    })
  }

  /** Cascades remove assignments, memberships, messages, check-ins and follow-ups in pathways; gifts become anonymous, tasks stay without a fiche. A household left empty goes too, and the seats of the sign-ups go to the waiting lists. */
  async remove(actor: AuthUser, id: string) {
    // It would remove their access too: same refusal as in AccountsService.
    if (id === actor.personId) throw new BadRequestException('Vous ne pouvez pas supprimer votre propre fiche : vous perdriez votre accès. Demandez à un autre administrateur.')
    await this.ensure(id)
    await this.prisma.$transaction(async (tx) => {
      await keepAnAdmin(tx, id)
      const { events, households } = await lockPeople(tx, [id])
      // An event joined just before is not held, and cannot be any more: see the order in common/locks.ts.
      if (await tx.registration.count({ where: { personId: id, eventId: { notIn: events } } })) throw new ConflictException('Cette personne vient de s’inscrire à un événement. Réessayez.')
      // Same for a household joined just before: it would stay, empty.
      if (await tx.householdMember.count({ where: { personId: id, householdId: { notIn: households } } })) throw new ConflictException('Cette personne vient de rejoindre un foyer. Réessayez.')
      await tx.person.delete({ where: { id } })
      for (const eventId of events) await this.registrations.promote(tx, eventId)
      for (const household of households) await removeIfEmpty(tx, household)
    })
  }

  private async ensure(id: string) {
    if (!(await this.prisma.person.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Personne introuvable')
  }
}

@Roles('admin')
@Controller('people')
export class PeopleController {
  constructor(private readonly service: PeopleService) {}

  @Delegate('people')
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreatePersonDto) {
    return this.service.create(user, dto)
  }

  @Delegate('people')
  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdatePersonDto) {
    return this.service.update(user, id, dto)
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.service.remove(actor, id)
  }
}

@Module({
  imports: [CalendarModule],
  controllers: [PeopleImportController, InactivePeopleController, PersonalDataController, MergeController, HouseholdsController, PersonListsController, CustomFieldsController, PeopleController],
  providers: [PeopleService, PeopleImportService, PersonalDataService, MergeService, HouseholdsService, PersonListsService, CustomFieldsService],
})
export class PeopleModule {}
