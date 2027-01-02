import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Header, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post, Put, Query } from '@nestjs/common'
import { OmitType, PartialType } from '@nestjs/swagger'
import type { AuthUser, CustomValue, Form, FormAnswer, FormQuestion, FormQuestionType, FormResponse } from '@rassemble/shared'
import { Transform, Type } from 'class-transformer'
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsDateString, IsDefined, IsIn, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, ValidateNested } from 'class-validator'
import { runAutomations } from '../automations/rules'
import { CurrentUser, Delegate, Roles } from '../auth/decorators'
import { VisibleAs } from '../auth/view-as'
import { today } from '../calendar/rules'
import { Clearable } from '../common/clearable'
import { holdForm, holdPeople, lockForm } from '../common/locks'
import { checkLoss, ConfirmedLossDto } from '../common/loss'
import { FORM_INCLUDE, RESPONSE_INCLUDE, toForm, toFormResponse } from '../common/mappers'
import { createOnce, replayed } from '../common/once'
import { checkPrevious, holds } from '../common/previous'
import { tooLong, trim } from '../common/requests'
import type { Prisma } from '../generated/prisma/client'
import { ONE_LINE, OPTIONS_MAX } from '../people/custom-fields'
import { CustomFieldOptionDto } from '../people/custom-fields.controller'
import { snapshot } from '../common/snapshot'
import { PrismaService } from '../prisma/prisma.service'
import { answerRefusal, lossesOf, lossText, openingRefusal, QUESTION_TYPES, QUESTIONS_MAX, questionsRefusal, readResponse, responsesCsv, responsesText, sameQuestions, typeRefusal, type QuestionInput } from './rules'

export class FormQuestionDto implements QuestionInput {
  /** An existing question keeps its id, so its answers stay; without one, or with a new one, it is added. */
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Une question ne peut pas être vide.' }) @MaxLength(200, { message: tooLong }) @Matches(ONE_LINE) title: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(300, { message: tooLong }) help?: string
  @IsIn(QUESTION_TYPES) type: FormQuestionType
  @IsBoolean() required: boolean
  /** The whole list, in order. In a change, a choice left out is removed. */
  @IsOptional() @IsArray() @ArrayMaxSize(OPTIONS_MAX) @ValidateNested({ each: true }) @Type(() => CustomFieldOptionDto) options?: CustomFieldOptionDto[]
}

export class CreateFormDto {
  /** Optional client-generated id. */
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le titre du formulaire est obligatoire.' }) @MaxLength(150, { message: tooLong }) title: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(2000, { message: tooLong }) intro?: string
  @Clearable() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) deadline?: string | null
  /** The whole list, in order. In a change, a question left out is removed. */
  @IsOptional() @IsArray() @ArrayMaxSize(QUESTIONS_MAX) @ValidateNested({ each: true }) @Type(() => FormQuestionDto) questions?: FormQuestionDto[]
}

export class UpdateFormDto extends PartialType(OmitType(CreateFormDto, ['id'])) {
  /** Required with `questions`: the version the admin has changed. */
  @IsOptional() @IsInt() revision?: number
  /** What the other changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
  /** Number of answers the admin has agreed to lose. */
  @IsOptional() @IsInt() @Min(0) confirmedLoss?: number
}

export class RemoveFormDto extends ConfirmedLossDto {}

export class FormAnswerDto implements FormAnswer {
  @IsString() @IsNotEmpty() questionId: string
  /** Checked against the type of its question in readResponse(). */
  @IsDefined() value: CustomValue
}

export class RespondDto {
  /** The version of the questions that was answered. */
  @IsInt() revision: number
  @IsArray() @ArrayMaxSize(QUESTIONS_MAX) @ArrayUnique((a?: FormAnswerDto) => a?.questionId) @ValidateNested({ each: true }) @Type(() => FormAnswerDto) answers: FormAnswerDto[]
}

type Tx = Prisma.TransactionClient

/** The same for a draft and for an unknown form: a member never learns that a draft exists. */
const NOT_FOUND = 'Formulaire introuvable'

/** Forms, written by the admins. */
@Injectable()
export class FormsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Runs `fn` with the form as it is now, while nobody answers or changes it. */
  private change<T>(id: string, fn: (tx: Tx, form: Form) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        if (!(await lockForm(tx, id))) throw new NotFoundException(NOT_FOUND)
        return fn(tx, await this.read(tx, id))
      },
      // Up to 30 questions of 30 choices, written one by one.
      { timeout: 20_000 },
    )
  }

  private async read(tx: Tx, id: string): Promise<Form> {
    const form = await tx.form.findUnique({ where: { id }, include: FORM_INCLUDE })
    if (!form) throw new NotFoundException(NOT_FOUND)
    return toForm(form)
  }

  /** Always a draft. */
  async create(user: AuthUser, dto: CreateFormDto): Promise<Form> {
    const { id, title, intro, deadline, questions = [] } = dto
    const refusal = questionsRefusal(questions)
    if (refusal) throw new BadRequestException(refusal)
    const data = { id, title, intro, deadline: deadline && new Date(deadline), questions: { create: questions.map((q, position) => this.newQuestion(q, position)) } }
    return createOnce(
      this.prisma,
      { user, kind: 'form', request: dto },
      async (tx) => toForm(await tx.form.create({ data, include: FORM_INCLUDE })),
      async (tx, id) => {
        const row = await tx.form.findUnique({ where: { id }, include: FORM_INCLUDE })
        return row && toForm(row)
      },
    )
  }

  private newQuestion({ options = [], ...q }: QuestionInput, position: number) {
    return { ...q, position, options: { create: options.map((o, i) => ({ id: o.id, name: o.name, position: i })) } }
  }

  update(id: string, { questions, revision, confirmedLoss, ...dto }: UpdateFormDto): Promise<Form> {
    return this.change(id, async (tx, form) => {
      const same = checkPrevious(dto, form)
      const { title, intro, deadline } = dto
      // Another version: maybe the one made by the first sending of this same form, its new questions sent without ids.
      const saved = questions === undefined || sameQuestions(form.questions, questions) || (revision !== form.revision && holds(questions, form.questions))
      if (same && saved) return replayed(form)
      if (!saved) {
        if (revision !== form.revision) throw new ConflictException('Les questions viennent d’être modifiées par quelqu’un d’autre. Rien n’a été enregistré : rouvrez le formulaire.')
        await this.checkQuestions(tx, form, questions, confirmedLoss)
        await this.replaceQuestions(tx, form, questions)
      }
      await tx.form.update({ where: { id }, data: { title, intro, deadline: deadline && new Date(deadline), revision: saved ? undefined : { increment: 1 } } })
      return this.read(tx, id)
    })
  }

  private async checkQuestions(tx: Tx, form: Form, questions: QuestionInput[], confirmedLoss?: number) {
    const refusal = questionsRefusal(questions)
    if (refusal) throw new BadRequestException(refusal)
    if (form.status !== 'draft' && !questions.length) throw new ConflictException('Un formulaire déjà ouvert garde au moins une question.')
    const typeProblem = typeRefusal(form.questions, questions, (await tx.formResponse.count({ where: { formId: form.id } })) > 0)
    if (typeProblem) throw new ConflictException(typeProblem)
    const losses = lossesOf(form.questions, questions, await this.uses(tx, form.id))
    checkLoss(losses.reduce((n, l) => n + l.count, 0), confirmedLoss, lossText(losses))
  }

  /** Number of responses by question id, and by choice id. */
  private async uses(tx: Tx, formId: string): Promise<Map<string, number>> {
    const answers = await tx.formAnswer.findMany({ where: { question: { formId } }, select: { responseId: true, questionId: true, optionId: true } })
    const uses = new Map<string, Set<string>>()
    for (const { responseId, questionId, optionId } of answers) for (const id of [questionId, optionId]) if (id) uses.set(id, (uses.get(id) ?? new Set()).add(responseId))
    return new Map([...uses].map(([id, responses]) => [id, responses.size]))
  }

  private async replaceQuestions(tx: Tx, form: Form, questions: QuestionInput[]) {
    const removed = form.questions.filter((q) => !questions.some((kept) => kept.id === q.id))
    await tx.formQuestion.deleteMany({ where: { id: { in: removed.map((q) => q.id) } } })
    for (const [position, question] of questions.entries()) {
      const current = form.questions.find((q) => q.id === question.id)
      if (!current) await tx.formQuestion.create({ data: { ...this.newQuestion(question, position), formId: form.id } })
      else {
        const { title, help = '', type, required, options = [] } = question
        await tx.formQuestion.update({ where: { id: current.id }, data: { title, help, type, required, position } })
        await this.replaceOptions(tx, current, options)
      }
    }
  }

  private async replaceOptions(tx: Tx, { id: questionId, options: current }: FormQuestion, options: CustomFieldOptionDto[]) {
    const removed = current.filter((o) => !options.some((kept) => kept.id === o.id))
    await tx.formOption.deleteMany({ where: { id: { in: removed.map((o) => o.id) } } })
    for (const [position, { id, name }] of options.entries()) {
      if (current.some((o) => o.id === id)) await tx.formOption.update({ where: { id }, data: { name, position } })
      else await tx.formOption.create({ data: { id, questionId, name, position } })
    }
  }

  open(id: string): Promise<Form> {
    return this.change(id, async (tx, form) => {
      const refusal = openingRefusal(form, today())
      if (refusal) throw new ConflictException(refusal)
      if (form.status === 'open') return replayed(form)
      return toForm(await tx.form.update({ where: { id }, data: { status: 'open' }, include: FORM_INCLUDE }))
    })
  }

  close(id: string): Promise<Form> {
    return this.change(id, async (tx, form) => {
      if (form.status === 'draft') throw new ConflictException('Ce formulaire n’a pas encore été ouvert.')
      if (form.status === 'closed') return replayed(form)
      return toForm(await tx.form.update({ where: { id }, data: { status: 'closed' }, include: FORM_INCLUDE }))
    })
  }

  /** Its responses go with it. */
  async remove(id: string, { confirmedLoss }: RemoveFormDto) {
    await this.change(id, async (tx) => {
      const responses = await tx.formResponse.count({ where: { formId: id } })
      checkLoss(responses, confirmedLoss, `Supprimer ce formulaire efface aussi ${responsesText(responses)}.`)
      await tx.form.delete({ where: { id } })
    })
  }

  /** Everyone's, the latest first. */
  async responses(id: string): Promise<FormResponse[]> {
    await this.read(this.prisma, id)
    return (await this.prisma.formResponse.findMany({ where: { formId: id }, include: RESPONSE_INCLUDE, orderBy: { updatedAt: 'desc' } })).map(toFormResponse)
  }

  async exportCsv(id: string): Promise<string> {
    const { questions } = await this.read(this.prisma, id)
    const rows = await snapshot(this.prisma, (tx) =>
      tx.formResponse.findMany({
        where: { formId: id },
        include: { ...RESPONSE_INCLUDE, person: { select: { firstName: true, lastName: true } } },
        orderBy: [{ person: { lastName: 'asc' } }, { person: { firstName: 'asc' } }],
      }),
    )
    return responsesCsv(questions, rows.map((r) => ({ ...toFormResponse(r), ...r.person })))
  }
}

/** The response of the signed-in person, whatever their role: nobody answers for someone else. */
@Injectable()
export class FormResponsesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Runs `fn` while the form stays open and unchanged, and alone for this person. */
  private answer<T>(user: AuthUser, id: string, fn: (tx: Tx, form: Form) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      const row = (await holdForm(tx, id)) && (await tx.form.findUnique({ where: { id }, include: FORM_INCLUDE }))
      if (!row || row.status === 'draft') throw new NotFoundException(NOT_FOUND)
      const form = toForm(row)
      const refusal = answerRefusal(form, today())
      if (refusal) throw new ConflictException(refusal)
      // Deleted or merged since the request came in.
      if (!(await holdPeople(tx, [user.personId])).length) throw new ConflictException('Votre fiche vient d’être modifiée. Reconnectez-vous, puis réessayez.')
      return fn(tx, form)
    })
  }

  /** Replaces the whole response: sent twice, it stays a single one. */
  respond(user: AuthUser, id: string, { revision, answers }: RespondDto): Promise<FormResponse> {
    return this.answer(user, id, async (tx, form) => {
      if (revision !== form.revision) throw new ConflictException('Les questions viennent de changer. Votre réponse n’est pas enregistrée : relisez le formulaire, puis envoyez-la de nouveau.')
      const read = readResponse(form.questions, answers)
      if ('errors' in read) throw new BadRequestException(read.errors)
      const key = { formId: id, personId: user.personId }
      const first = !(await tx.formResponse.count({ where: key }))
      const response = await tx.formResponse.upsert({ where: { formId_personId: key }, create: key, update: { updatedAt: new Date() } })
      await tx.formAnswer.deleteMany({ where: { responseId: response.id } })
      await tx.formAnswer.createMany({ data: read.lines.map((line) => ({ ...line, responseId: response.id })) })
      if (first) await runAutomations(tx, { trigger: 'formResponse', formId: id, personId: user.personId })
      return toFormResponse(await tx.formResponse.findUniqueOrThrow({ where: { id: response.id }, include: RESPONSE_INCLUDE }))
    })
  }

  async withdraw(user: AuthUser, id: string) {
    await this.answer(user, id, async (tx) => {
      const { count } = await tx.formResponse.deleteMany({ where: { formId: id, personId: user.personId } })
      if (!count) throw new NotFoundException('Vous n’avez pas de réponse à ce formulaire.')
    })
  }
}

@Roles('admin')
@Delegate('forms')
@Controller('forms')
export class FormsController {
  constructor(private readonly service: FormsService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateFormDto) {
    return this.service.create(user, dto)
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateFormDto) {
    return this.service.update(id, dto)
  }

  @Post(':id/open')
  @HttpCode(200)
  open(@Param('id') id: string) {
    return this.service.open(id)
  }

  @Post(':id/close')
  @HttpCode(200)
  close(@Param('id') id: string) {
    return this.service.close(id)
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string, @Query() dto: RemoveFormDto) {
    return this.service.remove(id, dto)
  }

  @VisibleAs()
  @Get(':id/responses')
  responses(@Param('id') id: string) {
    return this.service.responses(id)
  }

  @Get(':id/export')
  @Header('content-type', 'text/csv; charset=utf-8')
  @Header('cache-control', 'no-store')
  exportCsv(@Param('id') id: string) {
    return this.service.exportCsv(id)
  }
}

/** Open to members, for their own response only: the person always comes from the session. */
@Controller('forms')
export class FormResponsesController {
  constructor(private readonly service: FormResponsesService) {}

  @Put(':id/response')
  respond(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: RespondDto) {
    return this.service.respond(user, id, dto)
  }

  @Delete(':id/response')
  @HttpCode(204)
  withdraw(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.withdraw(user, id)
  }
}

@Module({ controllers: [FormsController, FormResponsesController], providers: [FormsService, FormResponsesService] })
export class FormsModule {}
