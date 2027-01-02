/**
 * Messages privés entre deux personnes : qui peut écrire à qui, et ce que chacune des deux retient de la conversation.
 * Règles pures : la base est lue et écrite dans private-messages.service.ts.
 */
import type { PrivateConversation as Shown, PrivateMessage as ShownMessage, PrivateMessageReport as ShownReport } from '@rassemble/shared'
import { adultWhere, listedWhere } from '../directory/rules'
import type { Prisma, PrivateConversation, PrivateMessage } from '../generated/prisma/client'

/** The same words for every refusal: they must not tell a minor from someone who blocked, or who has no account. */
export const REFUSAL = 'Vous ne pouvez pas écrire à cette personne.'

/** As long as in the discussion of a group. */
export const TEXT_MAX = 2000
export const REASON_MAX = 500
export const PAGE = 30
/** New conversations started by one person in 24 hours. Answering is never limited by it. */
export const NEW_PER_DAY = 10
export const DAY_MS = 86_400_000

type Pair = Pick<PrivateConversation, 'firstId' | 'secondId'>
type Side = 'first' | 'second'

/** One conversation per pair: the smaller id comes first, as the database checks. */
export const pairOf = (a: string, b: string): Pair => (a < b ? { firstId: a, secondId: b } : { firstId: b, secondId: a })

const sideOf = ({ firstId }: Pair, personId: string): Side => (firstId === personId ? 'first' : 'second')
export const otherOf = ({ firstId, secondId }: Pair, personId: string) => (firstId === personId ? secondId : firstId)

/** What one of the two people has read, blocked and been notified of. */
export interface Place {
  /** Up to the message at this position. */
  read: number
  blocked: boolean
  notified: boolean
}

export function placeOf(c: PrivateConversation, personId: string): Place {
  return sideOf(c, personId) === 'first' ? { read: c.firstRead, blocked: c.firstBlocked, notified: c.firstNotified } : { read: c.secondRead, blocked: c.secondBlocked, notified: c.secondNotified }
}

/** The columns to write for this person. */
export function columnsOf(pair: Pair, personId: string, { read, blocked, notified }: Partial<Place>) {
  return sideOf(pair, personId) === 'first' ? { firstRead: read, firstBlocked: blocked, firstNotified: notified } : { secondRead: read, secondBlocked: blocked, secondNotified: notified }
}

export const isBlocked = (c: PrivateConversation) => c.firstBlocked || c.secondBlocked

/**
 * Two conversations become one (merge of two fiches). Nothing not read yet is lost, even if a few older messages
 * count as unread again; a block stays. `unread`: position of the first message not read, if there is one.
 */
export function joinPlaces(a: Place & { unread?: number }, b: Place & { unread?: number }): Place {
  const unread = [a.unread, b.unread].filter((n) => n !== undefined)
  return { read: unread.length ? Math.min(...unread) - 1 : Math.max(a.read, b.read), blocked: a.blocked || b.blocked, notified: a.notified || b.notified }
}

/** Those who can receive a message at all: an account, and an adult by the rule of the directory. */
const ableWhere = (day: string): Prisma.PersonWhereInput => ({ user: { isNot: null }, ...adultWhere(day) })

/** Those this person may write to first: a group in common, or in the directory members see. */
const nearWhere = (personId: string, day: string): Prisma.PersonWhereInput => ({
  OR: [{ memberships: { some: { group: { members: { some: { personId } } } } } }, { user: { directoryEntry: listedWhere(day) } }],
})

/** Everyone this person may write to first. Blocks are read apart. */
export const contactsWhere = (personId: string, day: string): Prisma.PersonWhereInput => ({ id: { not: personId }, AND: [ableWhere(day), nearWhere(personId, day)] })

/** Among `ids`, those this person may write to. `wroteBack`: those who have written to them, who can always be answered. */
export const writableWhere = (personId: string, ids: string[], wroteBack: string[], day: string): Prisma.PersonWhereInput => ({
  id: { in: ids, not: personId },
  AND: [ableWhere(day), { OR: [{ id: { in: wroteBack } }, nearWhere(personId, day)] }],
})

export const toPrivateMessage = (m: Pick<PrivateMessage, 'id' | 'senderId' | 'text' | 'sentAt'>, reader: string, reported: boolean): ShownMessage => ({
  id: m.id,
  mine: m.senderId === reader,
  text: m.text,
  sentAt: m.sentAt.toISOString(),
  ...(reported && { reported }),
})

/** A conversation with its latest message: one row of the query of private-messages.service.ts. */
export interface ConversationRow extends PrivateConversation {
  messageId: string
  senderId: string
  text: string | null
  sentAt: Date
  reported: boolean
  unread: number
  /** The other person has written at least once. */
  received: boolean
}

export const toPrivateConversation = (row: ConversationRow, reader: string, writable: ReadonlySet<string>): Shown => ({
  id: row.id,
  personId: otherOf(row, reader),
  lastMessage: toPrivateMessage({ ...row, id: row.messageId }, reader, row.reported),
  unread: row.unread,
  blocked: placeOf(row, reader).blocked,
  canWrite: writable.has(otherOf(row, reader)),
})

export const REPORT_INCLUDE = { handledBy: { select: { personId: true } } } as const satisfies Prisma.PrivateMessageReportInclude

export const toPrivateReport = (r: Prisma.PrivateMessageReportGetPayload<{ include: typeof REPORT_INCLUDE }>): ShownReport => ({
  id: r.id,
  authorId: r.authorId,
  reporterId: r.reporterId,
  text: r.text,
  sentAt: r.sentAt.toISOString(),
  reason: r.reason,
  createdAt: r.createdAt.toISOString(),
  handledAt: r.handledAt?.toISOString() ?? null,
  handledBy: r.handledBy?.personId ?? null,
})
