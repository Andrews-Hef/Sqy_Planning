import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common'
import { OmitType, PartialType } from '@nestjs/swagger'
import type { AuthUser, ChoiceColor, ChoiceList, ListChoice, ListChoiceUses } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { IsIn, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator'
import { CurrentUser, Roles } from '../auth/decorators'
import { lockChoices } from '../common/locks'
import { checkLoss, ConfirmedLossDto } from '../common/loss'
import { MoveDto, moved } from '../common/move'
import { createOnce, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { tooLong, trim } from '../common/requests'
import type { Prisma } from '../generated/prisma/client'
import { ONE_LINE } from '../people/custom-fields'
import { PrismaService } from '../prisma/prisma.service'
import { choiceTable, countUses, holdUses, listChoices, replaceChoice } from './choices'
import { CHOICE_ID, CHOICE_LISTS, CHOICES_MAX, COLORS, NAME_MAX, nameRefusal, replacementRefusal, usesText } from './rules'

export class CreateListChoiceDto {
  /** Optional client-generated id. */
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Un choix ne peut pas être vide.' }) @MaxLength(NAME_MAX, { message: tooLong }) @Matches(ONE_LINE) name: string
  @IsIn(COLORS) color: ChoiceColor
}

export class UpdateListChoiceDto extends PartialType(OmitType(CreateListChoiceDto, ['id'])) {
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

export class RemoveListChoiceDto extends ConfirmedLossDto {
  /** Id of the choice that takes its place everywhere. Required when something uses it. */
  @IsOptional() @Matches(CHOICE_ID) replacement?: string
}

type Tx = Prisma.TransactionClient

const checkList = (list: string): ChoiceList => {
  const known = CHOICE_LISTS.find((l) => l === list)
  if (!known) throw new NotFoundException('Liste introuvable')
  return known
}

const find = (choices: ListChoice[], id: string) => {
  const choice = choices.find((c) => c.id === id)
  if (!choice) throw new NotFoundException('Ce choix n’existe plus. Rechargez la page.')
  return choice
}

function checkName(name: string, others: ListChoice[]) {
  const refusal = nameRefusal(name, others)
  if (refusal) throw new ConflictException(refusal)
}

@Injectable()
export class ListChoicesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Runs `fn` alone on this list, with its choices as they are now. */
  private change<T>(list: ChoiceList, fn: (tx: Tx, choices: ListChoice[]) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await lockChoices(tx, list)
      return fn(tx, await listChoices(tx, list))
    })
  }

  create(user: AuthUser, list: ChoiceList, dto: CreateListChoiceDto): Promise<ListChoice> {
    const { id, name, color } = dto
    return createOnce(
      this.prisma,
      { user, kind: 'listChoice', request: { ...dto, list } },
      async (tx) => {
        await lockChoices(tx, list)
        const table = choiceTable(tx, list)
        const rows = await table.findMany({ orderBy: { position: 'asc' } })
        if (rows.length >= CHOICES_MAX) throw new ConflictException(`${CHOICES_MAX} choix au plus dans une liste.`)
        checkName(name, rows)
        const created = await table.create({ data: { id, name, color, position: (rows.at(-1)?.position ?? -1) + 1 } })
        return { id: created.id, name, color }
      },
      async (tx, id) => (await listChoices(tx, list)).find((c) => c.id === id) ?? null,
    )
  }

  update(list: ChoiceList, id: string, dto: UpdateListChoiceDto): Promise<ListChoice> {
    const { name, color } = dto
    return this.change(list, async (tx, choices) => {
      const choice = find(choices, id)
      if (checkPrevious(dto, choice)) return replayed(choice)
      if (name !== undefined) checkName(name, choices.filter((c) => c.id !== id))
      await choiceTable(tx, list).update({ where: { id }, data: { name, color } })
      return { ...choice, ...(name !== undefined && { name }), ...(color && { color }) }
    })
  }

  /** Swaps the choice with its neighbour; nothing happens at either end. Returns the whole list, in order. */
  move(list: ChoiceList, id: string, move: MoveDto): Promise<ListChoice[]> {
    return this.change(list, async (tx, choices) => {
      find(choices, id)
      const ordered = moved(choices, id, move)
      if (ordered === choices) return replayed(choices)
      for (const [position, c] of ordered.entries()) await choiceTable(tx, list).update({ where: { id: c.id }, data: { position } })
      return ordered
    })
  }

  async uses(list: ChoiceList, id: string): Promise<ListChoiceUses> {
    find(await listChoices(this.prisma, list), id)
    return this.usesOf(this.prisma, list, id)
  }

  /** What uses it takes the replacement, in the same transaction. No automatic task starts: nobody has just become a member. */
  async remove(list: ChoiceList, id: string, { replacement, confirmedLoss }: RemoveListChoiceDto) {
    await this.change(list, async (tx, choices) => {
      const choice = find(choices, id)
      if (choice.kept) throw new ConflictException(`« ${choice.name} » ne peut pas être retiré. ${choice.kept}`)
      await holdUses(tx, list, id)
      const { total, detail } = await this.usesOf(tx, list, id)
      const refusal = replacementRefusal(choice, choices, replacement, detail)
      if (refusal) throw new BadRequestException(refusal)
      if (replacement !== undefined) {
        checkLoss(total, confirmedLoss, `« ${choice.name} » sera remplacé par « ${find(choices, replacement).name} » : ${detail}.`)
        await replaceChoice(tx, list, id, replacement)
      }
      await choiceTable(tx, list).delete({ where: { id } })
    })
  }

  private async usesOf(tx: Tx, list: ChoiceList, id: string): Promise<ListChoiceUses> {
    const counts = await countUses(tx, list, id)
    return { total: counts.reduce((n, c) => n + c.count, 0), detail: usesText(counts) }
  }
}

/** Full administrators only: this right is never delegated. */
@Roles('admin')
@Controller('list-choices/:list')
export class ListChoicesController {
  constructor(private readonly service: ListChoicesService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Param('list') list: string, @Body() dto: CreateListChoiceDto) {
    return this.service.create(user, checkList(list), dto)
  }

  @Patch(':id')
  update(@Param('list') list: string, @Param('id') id: string, @Body() dto: UpdateListChoiceDto) {
    return this.service.update(checkList(list), id, dto)
  }

  @Post(':id/move')
  @HttpCode(200)
  move(@Param('list') list: string, @Param('id') id: string, @Body() dto: MoveDto) {
    return this.service.move(checkList(list), id, dto)
  }

  /** What removing it would change. */
  @Get(':id/uses')
  uses(@Param('list') list: string, @Param('id') id: string) {
    return this.service.uses(checkList(list), id)
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('list') list: string, @Param('id') id: string, @Query() dto: RemoveListChoiceDto) {
    return this.service.remove(checkList(list), id, dto)
  }
}

@Module({ controllers: [ListChoicesController], providers: [ListChoicesService] })
export class ListChoicesModule {}
