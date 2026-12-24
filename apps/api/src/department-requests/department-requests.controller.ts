import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post, Query, UnauthorizedException } from '@nestjs/common'
import type { AssignedPart, AuthUser, DepartmentPart, DepartmentRequest, PastRequests, RequestCursor, RequestDesk, RequestMessage, RequestSettings } from '@rassemble/shared'
import { CurrentUser, Roles } from '../auth/decorators'
import { today } from '../calendar/rules'
import { holdDepartmentRequestAccounts, holdDepartmentRequestSettings, lockDepartmentRequest, lockDepartmentRequestSettings, lockDepartmentRequestsOf } from '../common/locks'
import { checkLoss, ConfirmedLossDto } from '../common/loss'
import { createOnce, replayed } from '../common/once'
import { snapshot } from '../common/snapshot'
import type { DepartmentRequestPart as PartRow, DepartmentRequest as RequestRow, Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { concerning, Concerns, namedAudience } from '../realtime/audience'
import { PastInboxDto, PastRequestsDto, RequestDecisionDto, RequestSettingsDto, RequestSubmissionDto } from './dto'
import { blocked, checkSettings, decide, emptySettings, lossText, mergeSettings, OPEN_MAX, OPEN_STATES, preparation, recipients, strandedParts } from './rules'

type Tx = Prisma.TransactionClient
type WithParts = RequestRow & { parts: PartRow[] }
type Status = Pick<PartRow, 'departmentId' | 'state'>

const includeParts = { parts: { orderBy: { position: 'asc' } } } as const
/** In the database, `by` is the id of the account. It never leaves the API: see `toMessage`. */
const historyOf = (part: Pick<PartRow, 'history'>) => part.history as unknown as RequestMessage[]

/** Account id → name, of those who wrote in these parts. Only read for a recipient of the same part. */
async function writersOf(tx: Tx, parts: PartRow[]) {
  const ids = parts.flatMap((part) => historyOf(part).flatMap((message) => message.by ?? []))
  const users = await tx.user.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, person: { select: { firstName: true, lastName: true } } } })
  return new Map(users.map((user) => [user.id, displayName(user.person)]))
}

/** Without `writers`, for the author of the request: the department answers, not one of its members. */
const toMessage = ({ at, action, text, by }: RequestMessage, writers?: ReadonlyMap<string, string>): RequestMessage => ({
  at, action, text,
  ...(writers && by && { by: writers.get(by) ?? 'compte supprimé' }),
})

function toPart(part: PartRow, siblings: Status[], writers?: ReadonlyMap<string, string>): DepartmentPart {
  return {
    id: part.id,
    departmentId: part.departmentId,
    departmentName: part.departmentName,
    questions: part.questions,
    answers: part.answers,
    state: part.state,
    revision: part.revision,
    blocked: blocked(part, siblings),
    history: historyOf(part).map((message) => toMessage(message, writers)),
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

const received = {
  request: {
    select: {
      circuitName: true, title: true, eventDate: true, createdAt: true,
      author: { select: { person: { select: { firstName: true, lastName: true } } } },
      parts: { select: { departmentId: true, state: true } },
    },
  },
} as const satisfies Prisma.DepartmentRequestPartInclude

const toAssigned = (row: Prisma.DepartmentRequestPartGetPayload<{ include: typeof received }>, writers: ReadonlyMap<string, string>): AssignedPart => ({
  ...toPart(row, row.request.parts, writers),
  ...requestHeader(row.request),
  authorName: displayName(row.request.author.person),
})

/** The answer to a write on a request: tells its author and the recipients of all its parts, since a decision may unblock another part. */
const concerningRequest = <T extends object>(result: T, row: WithParts) => concerning(result, [row.authorId, ...row.parts.flatMap((part) => part.recipientIds)])

const isOpen = { state: { in: [...OPEN_STATES] } } satisfies Prisma.DepartmentRequestPartWhereInput
const firstDay = () => new Date(today())
const DAY_MS = 86_400_000

const PAGE = 30
const newestFirst = [{ createdAt: 'desc' }, { id: 'asc' }] satisfies Prisma.DepartmentRequestOrderByWithRelationInput[]
const cursorOf = ({ at, id }: PastRequestsDto): RequestCursor | undefined => (at && id ? { at, id } : undefined)
/** One row more than a page was read, to know whether another one follows. */
const pageOf = <R, T>(rows: R[], items: T[], cursor: (row: R) => RequestCursor): PastRequests<T> => ({ items, ...(rows.length > PAGE && { next: cursor(rows[PAGE - 1]) }) })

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
    departments: (row.departments as unknown as RequestSettings['departments']).map((d) => ({ ...d, revision: d.revision ?? 0 })),
    circuits: (row.circuits as unknown as RequestSettings['circuits']).map((c) => ({ ...c, revision: c.revision ?? 0 })),
  } : emptySettings()
}

const assignedTo = (settings: RequestSettings, user: AuthUser) => settings.departments.filter((d) => d.recipientIds.includes(user.id)).map(({ id, name }) => ({ id, name }))

/** The only parts a recipient reads: addressed to them when sent, in a department still theirs, never their own. */
const inboxOf = (settings: RequestSettings, user: AuthUser): Prisma.DepartmentRequestPartWhereInput => ({
  departmentId: { in: assignedTo(settings, user).map((d) => d.id) }, recipientIds: { has: user.id }, request: { authorId: { not: user.id } },
})

/** Accounts of each department that lose it with these settings. */
function revocations(current: RequestSettings, next: RequestSettings) {
  return current.departments.flatMap((department) => {
    const kept = next.departments.find((d) => d.id === department.id)?.recipientIds
    const accounts = department.recipientIds.filter((id) => !kept?.includes(id))
    return accounts.length ? [{ departmentId: department.id, accounts }] : []
  })
}

/** What these revocations, and nothing else, leave undecided for ever. */
async function lossOf(tx: Tx, revoked: ReturnType<typeof revocations>) {
  const loss = { unassigned: 0, stuck: 0 }
  if (!revoked.length) return loss
  const requests = await tx.departmentRequest.findMany({
    where: { parts: { some: { ...isOpen, OR: revoked.map(({ departmentId, accounts }) => ({ departmentId, recipientIds: { hasSome: accounts } })) } } },
    select: { parts: { select: { departmentId: true, state: true, requires: true, recipientIds: true } } },
  })
  const recipientIds = [...new Set(requests.flatMap((r) => r.parts.flatMap((p) => p.recipientIds)))]
  const active = new Set((await activeAccounts(tx, recipientIds)).map((a) => a.id))
  for (const { parts } of requests) {
    const { unassigned, stuck } = strandedParts(
      parts,
      (part) => part.recipientIds.some((id) => active.has(id)),
      (part) => part.recipientIds.some((id) => active.has(id) && !revoked.some((r) => r.departmentId === part.departmentId && r.accounts.includes(id))),
    )
    loss.unassigned += unassigned
    loss.stuck += stuck
  }
  return loss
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

  updateSettings(user: AuthUser, dto: RequestSettingsDto, confirmedLoss?: number): Promise<RequestSettings> {
    return this.prisma.$transaction(async (tx) => {
      await lockDepartmentRequestSettings(tx)
      const current = await settingsOf(tx)

      // Inactive accounts cannot be added. If an account disappears meanwhile, an admin can
      // still edit any other setting; the obsolete assignment is inert until removed.
      const ids = [...new Set([user.id, ...dto.departments.flatMap((d) => d.recipientIds)])]
      await holdDepartmentRequestAccounts(tx, ids)
      const accounts = await activeAccounts(tx, ids)
      if (!accounts.some((account) => account.id === user.id && account.role === 'admin')) throw new ForbiddenException('Accès réservé aux administrateurs')
      const next = mergeSettings(current, dto)
      if (next === current) return replayed(current)
      checkSettings(next)
      const active = new Set(accounts.map((account) => account.id))
      for (const department of dto.departments) {
        const previous = current.departments.find((d) => d.id === department.id)
        if (department.recipientIds.some((id) => !active.has(id) && !previous?.recipientIds.includes(id)))
          throw new BadRequestException('Un destinataire ne possède pas de compte actif.')
      }

      const revoked = revocations(current, next)
      const loss = await lossOf(tx, revoked)
      checkLoss(loss.unassigned + loss.stuck, confirmedLoss, lossText(loss))
      // Removing an assignment withdraws access to past requests permanently, even if an account
      // is later configured again. A new assignment never changes the snapshot taken at submission.
      for (const { departmentId, accounts } of revoked) {
        await tx.$executeRaw`
          UPDATE "department_request_parts"
          SET "recipientIds" = ARRAY(SELECT item FROM unnest("recipientIds") AS item WHERE NOT item = ANY(${accounts}::text[]))
          WHERE "departmentId" = ${departmentId} AND "recipientIds" && ${accounts}::text[]
        `
      }
      const data = {
        revision: next.revision,
        departments: next.departments as unknown as Prisma.InputJsonValue,
        circuits: next.circuits as unknown as Prisma.InputJsonValue,
      }
      await tx.departmentRequestSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data })
      return next
    }, { timeout: 20_000 })
  }

  desk(user: AuthUser): Promise<RequestDesk> {
    // All visibility and content come from one snapshot. A settings change cannot mix old
    // assignments with new content, and no response includes the raw configuration.
    return snapshot(this.prisma, async (tx) => {
      const settings = await settingsOf(tx)
      const accounts = await activeAccounts(tx, [...new Set([user.id, ...configuredIds(settings)])])
      assertActive(accounts, user)
      const active = new Set(accounts.map((a) => a.id))
      const names = new Map(accounts.map((a) => [a.id, displayName(a.person)]))
      const circuits = settings.circuits.filter((circuit) => circuit.enabled)
      const offered = new Set(circuits.flatMap((circuit) => circuit.steps.map((step) => step.departmentId)))
      const departments = settings.departments.filter((department) => offered.has(department.id)).map((department) => ({
        id: department.id,
        name: department.name,
        recipients: recipients(department, active, user.id).map((id) => names.get(id)!),
      }))

      const upcoming = { eventDate: { gte: firstDay() } }
      const own = await tx.departmentRequest.findMany({
        where: { authorId: user.id, OR: [{ parts: { some: isOpen } }, { ...upcoming, parts: { some: { state: 'accepted' } } }] },
        include: includeParts,
        orderBy: newestFirst,
      })
      const rows = await tx.departmentRequestPart.findMany({
        where: { AND: [inboxOf(settings, user), { OR: [isOpen, { state: 'accepted', request: upcoming }] }] },
        include: received,
        orderBy: [{ request: { createdAt: 'desc' } }, { position: 'asc' }, { id: 'asc' }],
      })
      const writers = await writersOf(tx, rows)
      return {
        revision: settings.revision, departments, circuits,
        mine: own.map((row) => toRequest(row, active)),
        inbox: rows.map((row) => toAssigned(row, writers)),
        receives: assignedTo(settings, user),
      }
    })
  }

  /** The author's requests with nothing left to decide, page by page. */
  pastMine(user: AuthUser, dto: PastRequestsDto): Promise<PastRequests<DepartmentRequest>> {
    return snapshot(this.prisma, async (tx) => {
      assertActive(await activeAccounts(tx, [user.id]), user)
      const after = cursorOf(dto)
      const rows = await tx.departmentRequest.findMany({
        where: {
          authorId: user.id, parts: { none: isOpen },
          ...(after && { OR: [{ createdAt: { lt: after.at } }, { createdAt: after.at, id: { gt: after.id } }] }),
        },
        include: includeParts,
        orderBy: newestFirst,
        take: PAGE + 1,
      })
      return pageOf(rows, rows.slice(0, PAGE).map((row) => toRequest(row)), (row) => ({ at: row.createdAt.toISOString(), id: row.id }))
    })
  }

  /** The parts already decided or withdrawn, page by page, under the same rules as the inbox. */
  pastInbox(user: AuthUser, dto: PastInboxDto): Promise<PastRequests<AssignedPart>> {
    return snapshot(this.prisma, async (tx) => {
      assertActive(await activeAccounts(tx, [user.id]), user)
      const after = cursorOf(dto)
      const monday = dto.week && new Date(dto.week)
      const rows = await tx.departmentRequestPart.findMany({
        where: {
          AND: [
            inboxOf(await settingsOf(tx), user),
            { departmentId: dto.departmentId },
            monday ? { state: 'accepted', request: { eventDate: { gte: monday, lt: new Date(monday.getTime() + 7 * DAY_MS) } } } : { NOT: isOpen },
            after ? { OR: [{ request: { createdAt: { lt: after.at } } }, { request: { createdAt: after.at }, id: { gt: after.id } }] } : {},
          ],
        },
        include: received,
        orderBy: [{ request: { createdAt: 'desc' } }, { id: 'asc' }],
        take: PAGE + 1,
      })
      const page = rows.slice(0, PAGE)
      const writers = await writersOf(tx, page)
      return pageOf(rows, page.map((row) => toAssigned(row, writers)), (row) => ({ at: row.request.createdAt.toISOString(), id: row.id }))
    })
  }

  submit(user: AuthUser, dto: RequestSubmissionDto): Promise<DepartmentRequest> {
    return createOnce(this.prisma, { user, kind: 'departmentRequest', request: dto }, async (tx) => {
      await holdDepartmentRequestSettings(tx)
      await lockDepartmentRequestsOf(tx, user.id)
      const settings = await settingsOf(tx)
      // Only lock the accounts that could receive this circuit, along with its author.
      const circuit = settings.circuits.find((c) => c.id === dto.circuitId && c.enabled)
      const selected = new Set(dto.parts.map((p) => p.departmentId))
      const offered = new Set(circuit?.steps.map((s) => s.departmentId))
      const ids = [...new Set([user.id, ...settings.departments.filter((d) => selected.has(d.id) && offered.has(d.id)).flatMap((d) => d.recipientIds)])]
      await holdDepartmentRequestAccounts(tx, ids)
      const accounts = await activeAccounts(tx, ids)
      assertActive(accounts, user)
      const open = await tx.departmentRequest.count({ where: { authorId: user.id, parts: { some: isOpen } } })
      if (open >= OPEN_MAX) throw new ConflictException(`Vous avez déjà ${OPEN_MAX} demandes en cours. Attendez une réponse ou retirez-en une avant d’en envoyer une autre.`)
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
      return concerningRequest(toRequest(row), row)
    }, async (tx, id) => {
      const row = await tx.departmentRequest.findFirst({ where: { id, authorId: user.id, author: { passwordHash: { not: null } } }, include: includeParts })
      return row && concerningRequest(toRequest(row), row)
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

      const answer = (parts: PartRow[]) => concerningRequest(toRequest({ ...row, parts }), row)
      if (row.parts.every((part) => part.state === 'withdrawn')) return replayed(answer(row.parts))

      const at = new Date().toISOString()
      const parts: PartRow[] = []
      for (const part of row.parts) {
        parts.push(part.state === 'withdrawn' ? part : await tx.departmentRequestPart.update({
          where: { id: part.id },
          data: { state: 'withdrawn', revision: { increment: 1 }, history: [...historyOf(part), { at, action: 'withdraw', text: '' }] as unknown as Prisma.InputJsonValue },
        }))
      }
      return answer(parts)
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

      // Only the recipients of a part learn which of them decided.
      const answer = async (current: PartRow) => concerningRequest(toPart(current, row.parts, author ? undefined : await writersOf(tx, [current])), row)
      // Each write adds one message and one revision: the answer to revision n is message n + 1. Sent again after a lost answer, it is already there.
      const saved = historyOf(part)[dto.revision + 1]
      if (saved?.by === user.id && saved.action === dto.action && saved.text === dto.text) return replayed(await answer(part))

      if (author && dto.action === 'reply' && !(await activeAccounts(tx, part.recipientIds)).length) {
        throw new ConflictException('Ce volet n’a plus de destinataire. Vérifiez le nouveau circuit avant de faire une autre demande.')
      }
      const state = decide(part, dto, author, blocked(part, row.parts))
      const updated = await tx.departmentRequestPart.update({
        where: { id },
        data: {
          state,
          revision: { increment: 1 },
          history: [...historyOf(part), { at: new Date().toISOString(), action: dto.action, text: dto.text, by: user.id }] as unknown as Prisma.InputJsonValue,
        },
      })
      return answer(updated)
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

  /** Without @Concerns: any open portal shows the circuits, their questions and the names of the recipients. */
  @Roles('admin')
  @Patch('settings')
  updateSettings(@CurrentUser() user: AuthUser, @Body() dto: RequestSettingsDto, @Query() { confirmedLoss }: ConfirmedLossDto) {
    return this.service.updateSettings(user, dto, confirmedLoss)
  }

  @Header('cache-control', 'no-store')
  @Get('past/mine')
  pastMine(@CurrentUser() user: AuthUser, @Query() query: PastRequestsDto) {
    return this.service.pastMine(user, query)
  }

  @Header('cache-control', 'no-store')
  @Get('past/inbox')
  pastInbox(@CurrentUser() user: AuthUser, @Query() query: PastInboxDto) {
    return this.service.pastInbox(user, query)
  }

  @Concerns(namedAudience)
  @Post()
  submit(@CurrentUser() user: AuthUser, @Body() dto: RequestSubmissionDto) {
    return this.service.submit(user, dto)
  }

  @Concerns(namedAudience)
  @Post(':id/withdraw') @HttpCode(200)
  withdraw(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.withdraw(user, id)
  }

  @Concerns(namedAudience)
  @Post('parts/:id/decision') @HttpCode(200)
  decision(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: RequestDecisionDto) {
    return this.service.decision(user, id, dto)
  }
}

@Module({ controllers: [DepartmentRequestsController], providers: [DepartmentRequestsService] })
export class DepartmentRequestsModule {}
