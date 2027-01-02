import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
import type { AuthUser, PrivateConversation as Shown, PrivateMessagePage, PrivateMessageReport, PrivateReportReceipt, SentPrivateMessage } from '@rassemble/shared'
import { today } from '../calendar/rules'
import { lockAccount, lockAccountsOf, lockPrivateConversation } from '../common/locks'
import { CHANGED, createOnce, replayed } from '../common/once'
import { snapshot } from '../common/snapshot'
import { isMinor } from '../directory/rules'
import { Prisma, type PrivateConversation } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { concerning } from '../realtime/audience'
import { RemindersService } from '../reminders/reminders.service'
import type { NewPrivateMessageDto } from './dto'
import { columnsOf, contactsWhere, DAY_MS, isBlocked, NEW_PER_DAY, otherOf, PAGE, pairOf, placeOf, REFUSAL, REPORT_INCLUDE, toPrivateConversation, toPrivateMessage, toPrivateReport, writableWhere, type ConversationRow } from './rules'

type Tx = Prisma.TransactionClient

const refused = () => new ForbiddenException(REFUSAL)
const mineWhere = (personId: string): Prisma.PrivateConversationWhereInput => ({ OR: [{ firstId: personId }, { secondId: personId }] })

/** What this person has not read in the conversation `c`. */
const unreadIn = (personId: string) => Prisma.sql`
  FROM "private_messages" u
  WHERE u."conversationId" = c."id" AND u."senderId" <> ${personId} AND u."text" IS NOT NULL
    AND u."position" > CASE WHEN c."firstId" = ${personId} THEN c."firstRead" ELSE c."secondRead" END`

/** For /bootstrap: a number, and nothing else. */
export async function countUnread(db: Tx, personId: string): Promise<number> {
  const [count] = await db.$queryRaw<{ unread: number }[]>`
    SELECT count(*)::int AS "unread" FROM "private_conversations" c JOIN LATERAL (SELECT 1 ${unreadIn(personId)}) m ON true
    WHERE c."firstId" = ${personId} OR c."secondId" = ${personId}`
  return count?.unread ?? 0
}

/** The reports this super-admin may read: never one about a message of their own. */
export const reportsFor = (user: AuthUser): Prisma.PrivateMessageReportWhereInput => ({ authorId: { not: user.personId } })

/**
 * Every query starts from the fiche of whoever asks: nobody else, whatever their rights, finds a conversation here.
 * A minor is refused everywhere, in the same words as anyone who cannot be written to.
 */
@Injectable()
export class PrivateMessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reminders: RemindersService,
  ) {}

  list(user: AuthUser): Promise<Shown[]> {
    return snapshot(this.prisma, async (tx) => {
      await this.checkAdult(tx, user)
      return this.conversations(tx, user.personId)
    })
  }

  /** Everyone they may write to, conversation or not. */
  contacts(user: AuthUser): Promise<string[]> {
    return snapshot(this.prisma, async (tx) => {
      await this.checkAdult(tx, user)
      const conversations = await tx.privateConversation.findMany({ where: { AND: [mineWhere(user.personId), { OR: [{ firstBlocked: true }, { secondBlocked: true }] }] } })
      const blocked = new Set(conversations.map((c) => otherOf(c, user.personId)))
      const people = await tx.person.findMany({ where: contactsWhere(user.personId, today()), select: { id: true } })
      return people.map((p) => p.id).filter((id) => !blocked.has(id))
    })
  }

  /** The latest messages, or those before `before`. */
  page(user: AuthUser, id: string, before?: string): Promise<PrivateMessagePage> {
    return snapshot(this.prisma, async (tx) => {
      const { id: conversationId } = await this.find(tx, user, id)
      const first = before ? await this.message(tx, { id: before, conversationId }) : undefined
      const rows = await tx.privateMessage.findMany({
        where: { conversationId, ...(first && { position: { lt: first.position } }) },
        include: { report: { select: { reporterId: true } } },
        orderBy: { position: 'desc' },
        take: PAGE + 1,
      })
      const messages = rows.slice(0, PAGE).map((m) => toPrivateMessage(m, user.personId, m.report?.reporterId === user.personId))
      return { messages: messages.reverse(), more: rows.length > PAGE }
    })
  }

  /**
   * Every right is checked at each message, both accounts held. `creations` only keeps the id of the message: neither its
   * text, not even as a hash, nor who it is for. So what is sent a second time is compared with the message itself.
   */
  async send(user: AuthUser, { id, personId, text }: NewPrivateMessageDto): Promise<SentPrivateMessage> {
    const me = user.personId
    let notify = false
    const sent = await createOnce(
      this.prisma,
      { user, kind: 'privateMessage', request: { id } },
      async (tx) => {
        const accounts = await lockAccountsOf(tx, [me, personId])
        if (me === personId || accounts.length < 2) throw refused()
        await this.checkAdult(tx, user)
        const conversation = await this.openTo(tx, me, personId)
        const message = await tx.privateMessage.create({ data: { id, conversationId: conversation.id, senderId: me, text } })
        notify = !placeOf(conversation, personId).notified && (await this.reminders.wantsMessages(tx, personId))
        if (notify) await tx.privateConversation.update({ where: { id: conversation.id }, data: columnsOf(conversation, personId, { notified: true }) })
        return this.sent(tx, me, conversation, message)
      },
      async (tx) => {
        const row = await tx.privateMessage.findFirst({ where: { id, senderId: me }, include: { conversation: true } })
        if (!row) return null
        if (otherOf(row.conversation, me) !== personId || (row.text !== null && row.text !== text)) throw new ConflictException(CHANGED)
        return this.sent(tx, me, row.conversation, row)
      },
    )
    if (notify) this.reminders.notifyMessage(personId)
    return sent
  }

  /** Read up to this message. Opening the conversation also lets the next message be notified. */
  read(user: AuthUser, id: string, upTo: string): Promise<Shown> {
    return this.locked(user, id, async (tx, conversation) => {
      const { position } = await this.message(tx, { id: upTo, conversationId: id })
      const { read, notified } = placeOf(conversation, user.personId)
      const known = read >= position && !notified
      if (!known) await tx.privateConversation.update({ where: { id }, data: columnsOf(conversation, user.personId, { read: Math.max(read, position), notified: false }) })
      return this.mine(tx, user, id, known)
    })
  }

  /** The other person is not told, hence an answer that concerns only the author of the block. */
  block(user: AuthUser, id: string, blocked: boolean): Promise<Shown> {
    return this.locked(user, id, async (tx, conversation) => {
      const known = placeOf(conversation, user.personId).blocked === blocked
      if (!known) await tx.privateConversation.update({ where: { id }, data: columnsOf(conversation, user.personId, { blocked }) })
      return this.mine(tx, user, id, known)
    })
  }

  /** The text leaves the database. A copy stays only in a report made before. */
  remove(user: AuthUser, id: string, messageId: string): Promise<SentPrivateMessage> {
    return this.locked(user, id, async (tx, conversation) => {
      const message = await this.message(tx, { id: messageId, conversationId: id, senderId: user.personId })
      if (message.text === null) return replayed(await this.sent(tx, user.personId, conversation, message))
      return this.sent(tx, user.personId, conversation, await tx.privateMessage.update({ where: { id: messageId }, data: { text: null } }))
    })
  }

  /** Copies this message alone for the super-admins. One report per message: the first one stays. */
  report(user: AuthUser, id: string, messageId: string, reason: string): Promise<PrivateReportReceipt> {
    return this.locked(user, id, async (tx) => {
      const { text, sentAt, senderId } = await this.message(tx, { id: messageId, conversationId: id })
      if (senderId === user.personId) throw new BadRequestException('Vous ne pouvez signaler qu’un message reçu.')
      const readers = await tx.user.findMany({ where: { role: 'admin', passwordHash: { not: null }, personId: { not: senderId } }, select: { id: true } })
      const receipt = concerning({ read: readers.length > 0 }, [user.id, ...readers.map((r) => r.id)])
      if (await tx.privateMessageReport.count({ where: { messageId } })) return replayed(receipt)
      if (text === null) throw new ConflictException('Ce message vient d’être supprimé : il ne peut plus être signalé.')
      await tx.privateMessageReport.create({ data: { messageId, authorId: senderId, reporterId: user.personId, text, sentAt, reason } })
      return receipt
    })
  }

  async reports(user: AuthUser): Promise<PrivateMessageReport[]> {
    const rows = await this.prisma.privateMessageReport.findMany({ where: reportsFor(user), include: REPORT_INCLUDE, orderBy: [{ handledAt: { sort: 'desc', nulls: 'first' } }, { createdAt: 'desc' }, { id: 'asc' }] })
    return rows.map(toPrivateReport)
  }

  /** Two super-admins at once: the first one stays. */
  handle(user: AuthUser, id: string): Promise<PrivateMessageReport> {
    return this.prisma.$transaction(async (tx) => {
      await lockAccount(tx, user.id)
      const { count } = await tx.privateMessageReport.updateMany({ where: { ...reportsFor(user), id, handledAt: null }, data: { handledAt: new Date(), handledById: user.id } })
      const row = await tx.privateMessageReport.findFirst({ where: { ...reportsFor(user), id }, include: REPORT_INCLUDE })
      if (!row) throw new NotFoundException('Signalement introuvable.')
      return count ? toPrivateReport(row) : replayed(toPrivateReport(row))
    })
  }

  private async checkAdult(tx: Tx, user: AuthUser) {
    const { birthdate } = await tx.person.findUniqueOrThrow({ where: { id: user.personId }, select: { birthdate: true } })
    if (isMinor(birthdate, today())) throw refused()
  }

  /** One of their own conversations. Anyone else's does not exist for them. */
  private async find(tx: Tx, user: AuthUser, id: string): Promise<PrivateConversation> {
    await this.checkAdult(tx, user)
    const conversation = await tx.privateConversation.findFirst({ where: { id, ...mineWhere(user.personId) } })
    if (!conversation) throw new NotFoundException('Conversation introuvable.')
    return conversation
  }

  /** Same, held until the end: see common/locks.ts. */
  private locked<T>(user: AuthUser, id: string, write: (tx: Tx, conversation: PrivateConversation) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await this.find(tx, user, id)
      await lockPrivateConversation(tx, id)
      return write(tx, await this.find(tx, user, id))
    })
  }

  private async message(tx: Tx, where: Prisma.PrivateMessageWhereInput) {
    const message = await tx.privateMessage.findFirst({ where })
    if (!message) throw new NotFoundException('Message introuvable.')
    return message
  }

  /** The conversation of these two people, held and open to a message of `me`; started if there was none. Both accounts are held. */
  private async openTo(tx: Tx, me: string, personId: string): Promise<PrivateConversation> {
    const pair = pairOf(me, personId)
    const known = await tx.privateConversation.findUnique({ where: { firstId_secondId: pair }, select: { id: true } })
    if (known) await lockPrivateConversation(tx, known.id)
    const conversation = known && (await tx.privateConversation.findUniqueOrThrow({ where: { id: known.id } }))
    const wroteBack = known ? await tx.privateMessage.count({ where: { conversationId: known.id, senderId: personId } }) : 0
    const allowed = await tx.person.count({ where: writableWhere(me, [personId], wroteBack ? [personId] : [], today()) })
    if (!allowed || (conversation && isBlocked(conversation))) throw refused()
    if (conversation) return conversation

    const [{ started }] = await tx.$queryRaw<{ started: number }[]>`
      SELECT count(*)::int AS "started" FROM "private_conversations" c
      WHERE (c."firstId" = ${me} OR c."secondId" = ${me}) AND c."createdAt" > ${new Date(Date.now() - DAY_MS)}::timestamp
        AND (SELECT m."senderId" FROM "private_messages" m WHERE m."conversationId" = c."id" ORDER BY m."position" LIMIT 1) = ${me}`
    if (started >= NEW_PER_DAY) throw new ConflictException(`Vous avez commencé ${NEW_PER_DAY} nouvelles conversations en 24 heures. Réessayez plus tard ; celles que vous avez déjà restent ouvertes.`)
    return tx.privateConversation.create({ data: pair })
  }

  /** Those of one person, the latest message first. Prisma would read every message to keep the last one. */
  private async conversations(tx: Tx, me: string, id?: string): Promise<Shown[]> {
    const rows = await tx.$queryRaw<ConversationRow[]>`
      SELECT c.*, m."id" AS "messageId", m."senderId", m."text", m."sentAt", r."id" IS NOT NULL AS "reported",
             (SELECT count(*)::int ${unreadIn(me)}) AS "unread",
             EXISTS (SELECT 1 FROM "private_messages" w WHERE w."conversationId" = c."id" AND w."senderId" <> ${me}) AS "received"
      FROM "private_conversations" c
      CROSS JOIN LATERAL (SELECT * FROM "private_messages" WHERE "conversationId" = c."id" ORDER BY "position" DESC LIMIT 1) m
      LEFT JOIN "private_message_reports" r ON r."messageId" = m."id" AND r."reporterId" = ${me}
      WHERE (c."firstId" = ${me} OR c."secondId" = ${me}) ${id ? Prisma.sql`AND c."id" = ${id}` : Prisma.empty}
      ORDER BY m."position" DESC`
    const open = rows.filter((c) => !isBlocked(c))
    const others = (list: ConversationRow[]) => list.map((c) => otherOf(c, me))
    const writable = open.length ? await tx.person.findMany({ where: writableWhere(me, others(open), others(open.filter((c) => c.received)), today()), select: { id: true } }) : []
    const ids = new Set(writable.map((p) => p.id))
    return rows.map((row) => toPrivateConversation(row, me, ids))
  }

  /** The answer about one conversation, which concerns only the other screens of the same person. */
  private async mine(tx: Tx, user: AuthUser, id: string, known: boolean): Promise<Shown> {
    const [conversation] = await this.conversations(tx, user.personId, id)
    concerning(conversation, [user.id])
    return known ? replayed(conversation) : conversation
  }

  /** The answer about one message of `me`, which concerns both people. */
  private async sent(tx: Tx, me: string, { id, firstId, secondId }: PrivateConversation, message: Parameters<typeof toPrivateMessage>[0]): Promise<SentPrivateMessage> {
    const [conversation] = await this.conversations(tx, me, id)
    const accounts = await tx.user.findMany({ where: { personId: { in: [firstId, secondId] } }, select: { id: true } })
    return concerning({ conversation, message: toPrivateMessage(message, me, false) }, accounts.map((a) => a.id))
  }
}
