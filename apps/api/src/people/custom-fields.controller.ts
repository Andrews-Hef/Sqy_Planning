import { BadRequestException, Body, ConflictException, Controller, Delete, HttpCode, Injectable, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { OmitType, PartialType } from '@nestjs/swagger'
import type { AuthUser, CustomField, CustomFieldType, CustomValue, CustomValueInput } from '@rassemble/shared'
import { Transform, Type } from 'class-transformer'
import { ArrayMaxSize, IsArray, IsIn, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateIf, ValidateNested } from 'class-validator'
import { CurrentUser, Roles } from '../auth/decorators'
import { Clearable } from '../common/clearable'
import { lockFields } from '../common/locks'
import { MoveDto, moved } from '../common/move'
import { createOnce, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { tooLong, trim } from '../common/requests'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { FIELDS_MAX, FIELD_TYPES, NAME_MAX, nameRefusal, ONE_LINE, OPTIONS_MAX, optionsRefusal, removalRefusal, TEXT_MAX } from './custom-fields'
import { FIELD_INCLUDE, listFields, toCustomField } from './custom-values'

export class CustomFieldOptionDto {
  /** An existing choice keeps its id, so the fiches keep their value; without one, or with a new one, it is added. */
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Un choix ne peut pas être vide.' }) @MaxLength(NAME_MAX, { message: tooLong }) @Matches(ONE_LINE) name: string
}

export class CreateCustomFieldDto {
  /** Optional client-generated id. */
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le nom du champ est obligatoire.' }) @MaxLength(NAME_MAX, { message: tooLong }) @Matches(ONE_LINE) name: string
  @IsIn(FIELD_TYPES) type: CustomFieldType
  /** The whole list, in order. In a change, a choice left out is removed. */
  @IsOptional() @IsArray() @ArrayMaxSize(OPTIONS_MAX) @ValidateNested({ each: true }) @Type(() => CustomFieldOptionDto) options?: CustomFieldOptionDto[]
}

/** Without the type: it never changes. */
export class UpdateCustomFieldDto extends PartialType(OmitType(CreateCustomFieldDto, ['id', 'type'])) {
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

/** The other types are left to readInput(). */
const isText = (value: unknown) => typeof value !== 'boolean' && !Array.isArray(value)

/** A value sent with a fiche. Checked against the type of its field in readInput(). */
export class CustomValueDto implements CustomValueInput {
  @IsString() @Matches(/^[\w-]{1,64}$/) fieldId: string
  @Clearable() @ValidateIf((_, value) => isText(value)) @IsString() @MaxLength(TEXT_MAX) value: CustomValue | null
  /** What the field held when the form opened: see checkPrevious. */
  @Clearable() @ValidateIf((_, value) => isText(value)) @IsString() @MaxLength(TEXT_MAX) previous?: CustomValue | null
}

const NOT_FOUND = 'Champ introuvable'

/** The fields added to the fiches. Their values are written with the fiche (PeopleService). */
@Injectable()
export class CustomFieldsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Runs `fn` alone, with the fields as they are now. */
  private change<T>(fn: (tx: Prisma.TransactionClient, fields: CustomField[]) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await lockFields(tx)
      return fn(tx, await listFields(tx))
    })
  }

  async create(user: AuthUser, dto: CreateCustomFieldDto): Promise<CustomField> {
    const { id, name, type, options = [] } = dto
    const refusal = optionsRefusal(type, options)
    if (refusal) throw new BadRequestException(refusal)
    const create = async (tx: Prisma.TransactionClient) => {
      await lockFields(tx)
      const fields = await listFields(tx)
      if (fields.length >= FIELDS_MAX) throw new ConflictException(`${FIELDS_MAX} champs personnalisés au plus.`)
      this.checkName(name, fields)
      const last = await tx.customField.aggregate({ _max: { position: true } })
      const data = { id, name, type, position: (last._max.position ?? -1) + 1, options: { create: options.map((o, position) => ({ id: o.id, name: o.name, position })) } }
      return toCustomField(await tx.customField.create({ data, include: FIELD_INCLUDE }))
    }
    return createOnce(this.prisma, { user, kind: 'customField', request: dto }, create, async (tx, id) => {
      const field = await tx.customField.findUnique({ where: { id }, include: FIELD_INCLUDE })
      return field && toCustomField(field)
    })
  }

  update(id: string, dto: UpdateCustomFieldDto): Promise<CustomField> {
    const { name, options } = dto
    return this.change(async (tx, fields) => {
      const field = this.find(fields, id)
      if (checkPrevious(dto, field)) return replayed(field)
      if (name !== undefined) this.checkName(name, fields.filter((f) => f.id !== id))
      if (options) await this.replaceOptions(tx, field, options)
      return toCustomField(await tx.customField.update({ where: { id }, data: { name }, include: FIELD_INCLUDE }))
    })
  }

  /** Swaps the field with its neighbour; nothing happens at either end. Returns every field, in order. */
  move(id: string, move: MoveDto): Promise<CustomField[]> {
    return this.change(async (tx, fields) => {
      this.find(fields, id)
      const ordered = moved(fields, id, move)
      if (ordered === fields) return replayed(fields)
      for (const [position, f] of ordered.entries()) await tx.customField.update({ where: { id: f.id }, data: { position } })
      return ordered
    })
  }

  /** Its choices and its values on every fiche go with it. */
  async remove(id: string) {
    await this.change(async (tx, fields) => {
      this.find(fields, id)
      await tx.customField.delete({ where: { id } })
    })
  }

  private async replaceOptions(tx: Prisma.TransactionClient, field: CustomField, options: CustomFieldOptionDto[]) {
    const refusal = optionsRefusal(field.type, options)
    if (refusal) throw new BadRequestException(refusal)
    const removed = field.options.filter((o) => !options.some((kept) => kept.id === o.id))
    const counted = { by: ['optionId' as const], where: { optionId: { in: removed.map((o) => o.id) } }, _count: true as const }
    const uses = [...(await tx.customValue.groupBy(counted)), ...(await tx.customValueChoice.groupBy(counted))]
    const used = removalRefusal(removed, new Map(uses.map((u) => [u.optionId!, u._count])))
    if (used) throw new ConflictException(used)
    await tx.customFieldOption.deleteMany({ where: { id: { in: removed.map((o) => o.id) } } })
    for (const [position, { id, name }] of options.entries()) {
      if (field.options.some((o) => o.id === id)) await tx.customFieldOption.update({ where: { id }, data: { name, position } })
      else await tx.customFieldOption.create({ data: { id, fieldId: field.id, name, position } })
    }
  }

  private checkName(name: string, others: CustomField[]) {
    const refusal = nameRefusal(name, others.map((f) => f.name))
    if (refusal) throw new ConflictException(refusal)
  }

  private find(fields: CustomField[], id: string) {
    const field = fields.find((f) => f.id === id)
    if (!field) throw new NotFoundException(NOT_FOUND)
    return field
  }
}

@Roles('admin')
@Controller('custom-fields')
export class CustomFieldsController {
  constructor(private readonly service: CustomFieldsService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateCustomFieldDto) {
    return this.service.create(user, dto)
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateCustomFieldDto) {
    return this.service.update(id, dto)
  }

  @Post(':id/move')
  @HttpCode(200)
  move(@Param('id') id: string, @Body() dto: MoveDto) {
    return this.service.move(id, dto)
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.service.remove(id)
  }
}
