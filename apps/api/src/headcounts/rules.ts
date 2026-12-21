import { BadRequestException, ConflictException } from '@nestjs/common'
import type { Prisma } from '../generated/prisma/client'
import { wallClock } from '../groups/rules'
import { toCsv } from '../people/csv'

/** What a headcount is about: an event or a plan, never both. */
export type HeadcountTarget = { eventId: string } | { planId: string }

export function headcountTarget({ eventId, planId }: { eventId?: string; planId?: string }): HeadcountTarget {
  if (eventId && !planId) return { eventId }
  if (planId && !eventId) return { planId }
  throw new BadRequestException('Choisissez un événement ou une célébration.')
}

export interface HeadcountValues {
  total: number
  adults?: number | null
  children?: number | null
}

/** Columns to write. The detail is optional; when it is complete it must add up to the total. */
export function headcountColumns({ total, adults = null, children = null }: HeadcountValues) {
  if (adults !== null && children !== null && adults + children !== total) {
    throw new BadRequestException(`Adultes et enfants font ${adults + children}, pas ${total}.`)
  }
  if ((adults ?? 0) > total || (children ?? 0) > total) throw new BadRequestException('Le détail dépasse le total.')
  return { total, adults, children }
}

/**
 * A counted event or plan cannot move to the future. Call it after writing the new date, in the
 * same transaction: the row is then locked, and a headcount being created waits or is seen here.
 */
export async function checkCountedDate(tx: Prisma.TransactionClient, target: HeadcountTarget, start: Date) {
  if (start <= new Date()) return
  if (await tx.headcount.findFirst({ where: target, select: { id: true } })) {
    throw new ConflictException('Un comptage est déjà noté : supprimez-le avant de choisir une date future.')
  }
}

export interface HeadcountLine extends HeadcountValues {
  start: Date
  kind: 'event' | 'plan'
  title: string
}

const KIND_LABEL = { event: 'Événement', plan: 'Célébration' }

/** Export, most recent first. A missing detail stays empty: it does not mean zero. */
export function headcountsCsv(lines: HeadcountLine[]): string {
  const rows = [...lines]
    .sort((a, b) => b.start.getTime() - a.start.getTime())
    .map((l) => {
      const { date, time } = wallClock(l.start)
      return [date, time, KIND_LABEL[l.kind], l.title, ...[l.total, l.adults, l.children].map((n) => String(n ?? ''))]
    })
  return toCsv([['Date', 'Heure', 'Type', 'Titre', 'Total', 'Adultes', 'Enfants'], ...rows])
}
