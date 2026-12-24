import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header, HttpCode, Injectable, Module, NotFoundException, Param, Post, Put, UnauthorizedException } from '@nestjs/common'
import type { AssignedPart, AuthUser, DepartmentPart, DepartmentRequest, RequestDesk, RequestMessage, RequestSettings } from '@rassemble/shared'
import { CurrentUser, Roles } from '../auth/decorators'
import { holdDepartmentRequestAccounts, holdDepartmentRequestSettings, lockDepartmentRequest, lockDepartmentRequestSettings } from '../common/locks'
import { createOnce } from '../common/once'
import type { DepartmentRequestPart as PartRow, DepartmentRequest as RequestRow, Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { RequestDecisionDto, RequestSettingsDto, RequestSubmissionDto } from './dto'
import { blocked, checkRevision, checkSettings, decide, emptySettings, preparation, recipients } from './rules'

type Tx = Prisma.TransactionClient
type WithParts = RequestRow & { parts: PartRow[] }
type Status = Pick<PartRow, 'departmentId' | 'state'>

const includeParts = { parts: { orderBy: { position: 'asc' } } } as const
const historyOf = (part: PartRow) => part.history as unknown as RequestMessage[]

function toPart(part: PartRow, siblings: Status[]): DepartmentPart {
  return {
    id: part.id,
    departmentId: part.departmentId,
    departmentName: part.departmentName,
    questions: part.questions,
    answers: part.answers,
    state: part.state,
    revision: part.revision,
    blocked: blocked(part, siblings),
    history: historyOf(part),
  }
}

function requestHeader(row: Pick<RequestRow, 'circuitName' | 'title' | 'eventDate' | 'createdAt'>) {
  return {
    circuitName: row.circuitName,
    title: row.title,
    ...(row.eventDate && { eventDate: row.eventDate.toISOString().slice(0, 10) }),
    createdAt: row.createdAt.toISOString(),
  }
}

function toRequest(row: WithParts, active?: ReadonlySet<string>): DepartmentRequest {
  const parts = row.parts.map((p) => {
    const part = toPart(p, row.parts)
    if (active && (p.state === 'pending' || p.state === 'clarify') && !p.recipientIds.some((id) => active.has(id))) {
      part.unassigned = true
    }
    return part
  })
  return { id: row.id, ...requestHeader(row), parts }
}

async function settingsOf(tx: Tx): Promise<RequestSettings> {
  const row = await tx.departmentRequestSettings.findUnique({ where: { id: 1 } })
  return row ? {
    revision: row.revision,
    departments: row.departments as unknown as RequestSettings['departments'],
    circuits: row.circuits as unknown as RequestSettings['circuits'],
  } : emptySettings()
}

function configuredIds(settings: RequestSettings) {
  return [...new Set(settings.departments.flatMap((department) => department.recipientIds))]
}

async function activeAccounts(tx: Tx, ids: string[]) {
  return tx.user.findMany({
    where: { id: { in: ids }, passwordHash: { not: null } },
    select: { id: true, role: true, person: { select: { firstName: true, lastName: true } } },
  })
}

const displayName = (person: { firstName: string; lastName: string }) => `${person.firstName} ${person.lastName}`.trim()

function assertActive(accounts: { id: string }[], user: AuthUser) {
  if (!accounts.some((a) => a.id === user.id)) throw new UnauthorizedException('Session expirée')
}

const notFound = () => new NotFoundException('Demande introuvable.')

@Injectable()
export class DepartmentRequestsService {
  constructor(private readonly prisma: PrismaService) {}

  settings() {
    return settingsOf(this.prisma)
  }

  updateSettings(user: AuthUser, dto: RequestSettingsDto): Promise<RequestSettings> {
    return this.prisma.$transaction(async (tx) => {
      await lockDepartmentRequestSettings(tx)
      const current = await settingsOf(tx)
      checkRevision(current.revision, dto.revision)
      checkSettings(dto)

      // Inactive accounts cannot be added. If an account disappears meanwhile, an admin can
      // still edit any other setting; the obsolete assignment is inert until removed.
      const ids = [...new Set([user.id, ...configuredIds(dto)])]
      await holdDepartmentRequestAccounts(tx, ids)
      const accounts = await activeAccounts(tx, ids)
      if (!accounts.some((account) => account.id === user.id && account.role === 'admin')) throw new ForbiddenException('Accès réservé aux administrateurs')
      const active = new Set(accounts.map((account) => account.id))
      for (const department of dto.departments) {
        const previous = current.departments.find((d) => d.id === department.id)
        if (department.recipientIds.some((id) => !active.has(id) && !previous?.recipientIds.includes(id)))
          throw new BadRequestException('Un destinataire ne possède pas de compte actif.')
      }

      // Removing an assignment withdraws access to past requests permanently, even if an account
      // is later configured again. A new assignment never changes the snapshot taken at submission.
      for (const department of current.departments) {
        const next = dto.departments.find((d) => d.id === department.id)
        const revoked = department.recipientIds.filter((id) => !next?.recipientIds.includes(id))
        if (revoked.length) {
          await tx.$executeRaw`
            UPDATE "department_request_parts"
            SET "recipientIds" = ARRAY(SELECT item FROM unnest("recipientIds") AS item WHERE NOT item = ANY(${revoked}::text[]))
            WHERE "departmentId" = ${department.id} AND "recipientIds" && ${revoked}::text[]
          `
        }
      }
      const revision = current.revision + 1
      const data = {
        revision,
        departments: dto.departments as unknown as Prisma.InputJsonValue,
        circuits: dto.circuits as unknown as Prisma.InputJsonValue,
      }
      await tx.departmentRequestSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data })
      return { revision, departments: dto.departments, circuits: dto.circuits }
    }, { timeout: 20_000 })
  }

  desk(user: AuthUser): Promise<RequestDesk> {
    // All visibility and content come from one snapshot. A settings change cannot mix old
    // assignments with new content, and no response includes the raw configuration.
    return this.prisma.$transaction(async (tx) => {
      const settings = await settingsOf(tx)
      const accounts = await activeAccounts(tx, [...new Set([user.id, ...configuredIds(settings)])])
      assertActive(accounts, user)
      const active = new Set(accounts.map((a) => a.id))
      const names = new Map(accounts.map((a) => [a.id, displayName(a.person)]))
      const assigned = settings.departments.filter((department) => department.recipientIds.includes(user.id)).map((department) => department.id)
      const circuits = settings.circuits.filter((circuit) => circuit.enabled)
      const offered = new Set(circuits.flatMap((circuit) => circuit.steps.map((step) => step.departmentId)))
      const departments = settings.departments.filter((department) => offered.has(department.id)).map((department) => ({
        id: department.id,
        name: department.name,
        recipients: recipients(department, active, user.id).map((id) => names.get(id)!),
      }))

      const own = await tx.departmentRequest.findMany({
        where: { authorId: user.id },
        include: includeParts,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      })
      const rows = await tx.departmentRequestPart.findMany({
        where: { departmentId: { in: assigned }, recipientIds: { has: user.id }, request: { authorId: { not: user.id } } },
        include: {
          request: {
            select: {
              circuitName: true, title: true, eventDate: true, createdAt: true,
              author: { select: { person: { select: { firstName: true, lastName: true } } } },
              parts: { select: { departmentId: true, state: true } },
            },
          },
        },
        orderBy: [{ request: { createdAt: 'desc' } }, { position: 'asc' }, { id: 'asc' }],
      })
      const inbox: AssignedPart[] = rows.map((row) => ({
        ...toPart(row, row.request.parts),
        ...requestHeader(row.request),
        authorName: displayName(row.request.author.person),
      }))
      return { revision: settings.revision, departments, circuits, mine: own.map((row) => toRequest(row, active)), inbox, receives: assigned.length > 0 }
    }, { isolationLevel: 'RepeatableRead' })
  }

  submit(user: AuthUser, dto: RequestSubmissionDto): Promise<DepartmentRequest> {
    return createOnce(this.prisma, { user, kind: 'departmentRequest', request: dto }, async (tx) => {
      await holdDepartmentRequestSettings(tx)
      const settings = await settingsOf(tx)
      // Only lock the accounts that could receive this circuit, along with its author.
      const circuit = settings.circuits.find((c) => c.id === dto.circuitId && c.enabled)
      const selected = new Set(dto.parts.map((p) => p.departmentId))
      const offered = new Set(circuit?.steps.map((s) => s.departmentId))
      const ids = [...new Set([user.id, ...settings.departments.filter((d) => selected.has(d.id) && offered.has(d.id)).flatMap((d) => d.recipientIds)])]
      await holdDepartmentRequestAccounts(tx, ids)
      const accounts = await activeAccounts(tx, ids)
      assertActive(accounts, user)
      const { circuitName, parts } = preparation(settings, dto, new Set(accounts.map((a) => a.id)), user.id)
      const createdAt = new Date()
      const row = await tx.departmentRequest.create({
        data: {
          id: dto.id, authorId: user.id, title: dto.title,
          eventDate: dto.eventDate ? new Date(dto.eventDate) : null,
          circuitName, createdAt,
          parts: { create: parts.map((part) => ({ ...part, history: [{ at: createdAt.toISOString(), action: 'submit', text: '' }] })) },
        },
        include: includeParts,
      })
      return toRequest(row)
    }, async (tx, id) => {
      const row = await tx.departmentRequest.findFirst({ where: { id, authorId: user.id, author: { passwordHash: { not: null } } }, include: includeParts })
      return row && toRequest(row)
    })
  }

  withdraw(user: AuthUser, id: string): Promise<DepartmentRequest> {
    return this.prisma.$transaction(async (tx) => {
      await holdDepartmentRequestSettings(tx)
      await holdDepartmentRequestAccounts(tx, [user.id])
      assertActive(await activeAccounts(tx, [user.id]), user)
      await lockDepartmentRequest(tx, id)
      const row = await tx.departmentRequest.findFirst({ where: { id, authorId: user.id }, include: includeParts })
      if (!row) throw notFound()

      const at = new Date().toISOString()
      const parts: PartRow[] = []
      for (const part of row.parts) {
        parts.push(part.state === 'withdrawn' ? part : await tx.departmentRequestPart.update({
          where: { id: part.id },
          data: { state: 'withdrawn', revision: { increment: 1 }, history: [...historyOf(part), { at, action: 'withdraw', text: '' }] as unknown as Prisma.InputJsonValue },
        }))
      }
      return toRequest({ ...row, parts })
    })
  }

  decision(user: AuthUser, id: string, dto: RequestDecisionDto): Promise<DepartmentPart> {
    return this.prisma.$transaction(async (tx) => {
      await holdDepartmentRequestSettings(tx)
      await holdDepartmentRequestAccounts(tx, [user.id])
      assertActive(await activeAccounts(tx, [user.id]), user)
      const settings = await settingsOf(tx)
      const address = await tx.departmentRequestPart.findUnique({ where: { id }, select: { requestId: true } })
      if (!address) throw notFound()
      await lockDepartmentRequest(tx, address.requestId)
      const row = await tx.departmentRequest.findUnique({ where: { id: address.requestId }, include: includeParts })
      const part = row?.parts.find((p) => p.id === id)
      if (!row || !part) throw notFound()

      const author = row.authorId === user.id
      const department = settings.departments.find((d) => d.id === part.departmentId)
      if (!author && !(department?.recipientIds.includes(user.id) && part.recipientIds.includes(user.id))) throw notFound()

      if (author && dto.action === 'reply' && !(await activeAccounts(tx, part.recipientIds)).length) {
        throw new ConflictException('Ce volet n’a plus de destinataire. Vérifiez le nouveau circuit avant de faire une autre demande.')
      }
      const state = decide(part, dto, author, blocked(part, row.parts))
      const updated = await tx.departmentRequestPart.update({
        where: { id },
        data: {
          state,
          revision: { increment: 1 },
          history: [...historyOf(part), { at: new Date().toISOString(), action: dto.action, text: dto.text }] as unknown as Prisma.InputJsonValue,
        },
      })
      return toPart(updated, row.parts)
    })
  }
}

@Controller('department-requests')
export class DepartmentRequestsController {
  constructor(private readonly service: DepartmentRequestsService) {}

  @Header('cache-control', 'no-store')
  @Get()
  desk(@CurrentUser() user: AuthUser) {
    return this.service.desk(user)
  }

  @Roles('admin')
  @Header('cache-control', 'no-store')
  @Get('settings')
  settings() {
    return this.service.settings()
  }

  @Roles('admin')
  @Put('settings')
  updateSettings(@CurrentUser() user: AuthUser, @Body() dto: RequestSettingsDto) {
    return this.service.updateSettings(user, dto)
  }

  @Post()
  submit(@CurrentUser() user: AuthUser, @Body() dto: RequestSubmissionDto) {
    return this.service.submit(user, dto)
  }

  @Post(':id/withdraw') @HttpCode(200)
  withdraw(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.withdraw(user, id)
  }

  @Post('parts/:id/decision') @HttpCode(200)
  decision(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: RequestDecisionDto) {
    return this.service.decision(user, id, dto)
  }
}

@Module({ controllers: [DepartmentRequestsController], providers: [DepartmentRequestsService] })
export class DepartmentRequestsModule {}
