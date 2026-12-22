import { BadRequestException, Body, Controller, Delete, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { OmitType, PartialType } from '@nestjs/swagger'
import type { AuthUser } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { IsBoolean, IsDateString, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator'
import { CurrentUser, Roles } from '../auth/decorators'
import { Clearable } from '../common/clearable'
import { toTask } from '../common/mappers'
import { createOnce } from '../common/once'
import { tooLong, trim } from '../common/requests'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'

export class CreateTaskDto {
  /** Optional client-generated id (optimistic UI). */
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le titre de la tâche est obligatoire.' }) @MaxLength(150, { message: tooLong }) title: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(2000, { message: tooLong }) details?: string
  @Clearable() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) dueDate?: string | null
  @Clearable() @IsString() @MaxLength(64) assigneeId?: string | null
  @Clearable() @IsString() @MaxLength(64) personId?: string | null
}

export class UpdateTaskDto extends PartialType(OmitType(CreateTaskDto, ['id'])) {
  /** true: done, false: to do again. */
  @IsOptional() @IsBoolean() done?: boolean
}

const NOT_FOUND = 'Tâche introuvable'

/** What the admins have to do. Never sent to a member: the text may be about someone. */
@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService) {}

  create(user: AuthUser, dto: CreateTaskDto) {
    const { id, title, details, ...links } = dto
    return createOnce(
      this.prisma,
      { user, kind: 'task', request: dto },
      async (tx) => {
        await this.checkAssignee(tx, links.assigneeId)
        return toTask(await tx.task.create({ data: { id, title, details, ...this.links(links) } }))
      },
      async (tx, id) => {
        const row = await tx.task.findUnique({ where: { id } })
        return row && toTask(row)
      },
    )
  }

  async update(id: string, { title, details, done, ...links }: UpdateTaskDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.checkAssignee(tx, links.assigneeId)
      const current = await tx.task.findUnique({ where: { id }, select: { doneAt: true } })
      if (!current) throw new NotFoundException(NOT_FOUND)
      // Marked done twice: the first date stays.
      const doneAt = done === undefined ? undefined : done ? (current.doneAt ?? new Date()) : null
      return toTask(await tx.task.update({ where: { id }, data: { title, details, doneAt, ...this.links(links) } }))
    })
  }

  async remove(id: string) {
    const { count } = await this.prisma.task.deleteMany({ where: { id } })
    if (!count) throw new NotFoundException(NOT_FOUND)
  }

  private links({ dueDate, assigneeId, personId }: Pick<UpdateTaskDto, 'dueDate' | 'assigneeId' | 'personId'>) {
    return { dueDate: dueDate && new Date(dueDate), assigneeId, personId }
  }

  /** Holds the account until the end of the transaction: it cannot lose its role between the check and the write. */
  private async checkAssignee(tx: Prisma.TransactionClient, id?: string | null) {
    if (!id) return
    const admins = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "users" WHERE "id" = ${id} AND "role" = 'admin' FOR SHARE`
    if (!admins.length) throw new BadRequestException('Une tâche ne peut être confiée qu’à un administrateur.')
  }
}

@Roles('admin')
@Controller('tasks')
export class TasksController {
  constructor(private readonly service: TasksService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTaskDto) {
    return this.service.create(user, dto)
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateTaskDto) {
    return this.service.update(id, dto)
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.service.remove(id)
  }
}

@Module({ controllers: [TasksController], providers: [TasksService] })
export class TasksModule {}
