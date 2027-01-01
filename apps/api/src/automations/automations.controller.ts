import { BadRequestException, Body, ConflictException, Controller, Delete, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { OmitType, PartialType } from '@nestjs/swagger'
import type { AuthUser, AutomationTrigger } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator'
import { CurrentUser, Roles } from '../auth/decorators'
import { checkAssignee } from '../common/assignee'
import { Clearable } from '../common/clearable'
import { lockRow } from '../common/locks'
import { toAutomation } from '../common/mappers'
import { createOnce, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { tooLong, trim } from '../common/requests'
import { PrismaService } from '../prisma/prisma.service'

const TRIGGERS: AutomationTrigger[] = ['newVisitor', 'newMember', 'formResponse']
/** Each one may add a task for every new fiche: more would only bury the admins. */
const MAX = 20

export class CreateAutomationDto {
  @IsOptional() @IsUUID() id?: string
  @IsIn(TRIGGERS) trigger: AutomationTrigger
  @IsOptional() @IsString() @MaxLength(64) formId?: string
  /** Same limit as the title of a task. */
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le titre de la tâche est obligatoire.' }) @MaxLength(150, { message: tooLong }) title: string
  @Clearable() @IsInt() @Min(0) @Max(365) days?: number | null
  @Clearable() @IsString() @MaxLength(64) assigneeId?: string | null
}

/** What starts it does not change: delete it and create another. */
export class UpdateAutomationDto extends PartialType(OmitType(CreateAutomationDto, ['id', 'trigger', 'formId'])) {
  @IsOptional() @IsBoolean() active?: boolean
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

const NOT_FOUND = 'Automatisation introuvable'
const NOT_ADMIN = 'Une tâche ne peut être confiée qu’à un administrateur.'

@Injectable()
export class AutomationsService {
  constructor(private readonly prisma: PrismaService) {}

  create(user: AuthUser, dto: CreateAutomationDto) {
    const { id, trigger, formId, title, days, assigneeId } = dto
    if ((trigger === 'formResponse') !== !!formId) throw new BadRequestException(formId ? 'Le formulaire ne sert que pour une réponse à un formulaire.' : 'Choisissez le formulaire à suivre.')
    return createOnce(
      this.prisma,
      { user, kind: 'automation', request: dto },
      async (tx) => {
        await checkAssignee(tx, assigneeId, NOT_ADMIN)
        if ((await tx.automation.count()) >= MAX) throw new ConflictException(`Pas plus de ${MAX} automatisations : supprimez-en une d’abord.`)
        return toAutomation(await tx.automation.create({ data: { id, trigger, formId, title, days, assigneeId } }))
      },
      async (tx, id) => {
        const row = await tx.automation.findUnique({ where: { id } })
        return row && toAutomation(row)
      },
    )
  }

  async update(id: string, dto: UpdateAutomationDto) {
    const { title, days, assigneeId, active } = dto
    return this.prisma.$transaction(async (tx) => {
      await checkAssignee(tx, assigneeId, NOT_ADMIN)
      await lockRow(tx, 'automations', id)
      const current = await tx.automation.findUnique({ where: { id } })
      if (!current) throw new NotFoundException(NOT_FOUND)
      if (checkPrevious(dto, toAutomation(current))) return replayed(toAutomation(current))
      return toAutomation(await tx.automation.update({ where: { id }, data: { title, days, assigneeId, active } }))
    })
  }

  /** The tasks already created stay. */
  async remove(id: string) {
    const { count } = await this.prisma.automation.deleteMany({ where: { id } })
    if (!count) throw new NotFoundException(NOT_FOUND)
  }
}

@Roles('admin')
@Controller('automations')
export class AutomationsController {
  constructor(private readonly service: AutomationsService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAutomationDto) {
    return this.service.create(user, dto)
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateAutomationDto) {
    return this.service.update(id, dto)
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.service.remove(id)
  }
}

@Module({ controllers: [AutomationsController], providers: [AutomationsService] })
export class AutomationsModule {}
