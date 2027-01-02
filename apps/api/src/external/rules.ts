/** Règles des clés d'accès données à d'autres outils : forme de la clé, fin de validité, et ce que chaque contenu laisse lire. */
import type { ApiKey, ExternalContent, ExternalEvent, ExternalService } from '@rassemble/shared'
import { siteAnnouncementsWhere } from '../announcements/rules'
import { hashToken, newLinkToken } from '../auth/tokens'
import { today } from '../calendar/rules'
import { addDays } from '../common/days'
import type * as db from '../generated/prisma/client'
import type { Prisma } from '../generated/prisma/client'
import { zonedInstant } from '../groups/rules'

export const CONTENTS = ['events', 'services', 'announcements'] as const satisfies ExternalContent[]
export const NAME_MAX = 80
export const KEYS_MAX = 20

/** Says what it is wherever it is found, and never looks like the token of a session. */
const MARK = 'rsb_'
/** The mark, then what newLinkToken() produces: 32 random bytes in base64url. */
const HEADER = /^Bearer (rsb_[A-Za-z0-9_-]{43})$/

/** A new key. Only `columns` goes to the database. */
export function newKey() {
  const secret = MARK + newLinkToken().token
  return { secret, columns: { keyHash: hashToken(secret), prefix: secret.slice(0, MARK.length + 6) } }
}

/** Hash of the key in an Authorization header; undefined for anything else, a session included. */
export function keyHashIn(header: unknown) {
  const key = typeof header === 'string' ? HEADER.exec(header)?.[1] : undefined
  return key && hashToken(key)
}

/** `day`: the church's today. The last day still works. */
export const isExpired = (endDate: Date | null, day = today()) => endDate !== null && endDate.toISOString().slice(0, 10) < day

const USE_KEPT_MS = 3_600_000
/** One write an hour at most, however often the key is used. */
export const unrecordedUse = (now: Date): Prisma.ApiKeyWhereInput => ({ OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: new Date(now.getTime() - USE_KEPT_MS) } }] })

export const API_KEYS_ORDER = [{ createdAt: 'asc' }, { id: 'asc' }] satisfies Prisma.ApiKeyOrderByWithRelationInput[]

export const toApiKey = (k: Omit<db.ApiKey, 'keyHash'>): ApiKey => ({
  id: k.id,
  name: k.name,
  contents: k.contents,
  prefix: k.prefix,
  createdAt: k.createdAt.toISOString(),
  endDate: k.endDate?.toISOString().slice(0, 10),
  lastUsedAt: k.lastUsedAt?.toISOString(),
})

// ─── What other tools read: column by column, never a whole row ───

/** From this morning, so that a screen still shows what is going on today. */
export const PERIOD_DAYS = 90
export const RESULTS_MAX = 100

export function periodWhere(now = new Date()) {
  const day = today(now)
  return { gte: zonedInstant(day, '00:00'), lt: zonedInstant(addDays(day, PERIOD_DAYS), '00:00') }
}

export const EVENT_COLUMNS = { title: true, start: true, durationMin: true, location: true, description: true, categoryChoice: { select: { name: true } } } as const satisfies Prisma.CalendarEventSelect

export const toExternalEvent = (e: Prisma.CalendarEventGetPayload<{ select: typeof EVENT_COLUMNS }>): ExternalEvent => ({
  title: e.title,
  category: e.categoryChoice.name,
  start: e.start.toISOString(),
  end: new Date(e.start.getTime() + e.durationMin * 60_000).toISOString(),
  location: e.location,
  description: e.description ?? '',
})

/** Neither the series, an internal note, nor anyone who serves. */
export const SERVICE_COLUMNS = { title: true, date: true, serviceType: { select: { name: true } } } as const satisfies Prisma.PlanSelect

export const toExternalService = (p: Prisma.PlanGetPayload<{ select: typeof SERVICE_COLUMNS }>): ExternalService => ({
  title: p.title,
  type: p.serviceType.name,
  start: p.date.toISOString(),
})

/** Those of the public page, without the prayer subjects: they name people. */
export const externalAnnouncementsWhere = (day = today()): Prisma.AnnouncementWhereInput => ({ ...siteAnnouncementsWhere(day), kind: 'information' })
