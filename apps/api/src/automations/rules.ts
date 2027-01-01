/** Ce qui se fait tout seul : « quand ceci arrive, créer cette tâche ». */
import type { AutomationTrigger } from '@rassemble/shared'
import { today } from '../calendar/rules'
import type { Prisma } from '../generated/prisma/client'

export const AUTOMATIONS_ORDER = [{ createdAt: 'asc' }, { id: 'asc' }] satisfies Prisma.AutomationOrderByWithRelationInput[]

const DAY_MS = 24 * 3600_000

/** Column of a due date: `days` after `day` (YYYY-MM-DD). */
export const dueDate = (day: string, days: number | null) => (days === null ? null : new Date(Date.parse(day) + days * DAY_MS))

interface Happened {
  trigger: AutomationTrigger
  personId: string
  formId?: string
}

/**
 * Creates the tasks wanted for what has just been written, in the same transaction: both exist, or neither.
 * A task still to do about the same person is not created twice (a visitor who becomes a member, then a visitor again…).
 */
export async function runAutomations(tx: Prisma.TransactionClient, { trigger, personId, formId = undefined }: Happened) {
  const rules = await tx.automation.findMany({ where: { trigger, active: true, formId: formId ?? null }, orderBy: AUTOMATIONS_ORDER, include: { assignee: { select: { role: true } } } })
  if (!rules.length) return
  const open = new Set((await tx.task.findMany({ where: { personId, doneAt: null }, select: { title: true } })).map((t) => t.title))
  for (const { title, days, assigneeId, assignee } of rules) {
    if (open.has(title)) continue
    open.add(title)
    await tx.task.create({ data: { title, personId, dueDate: dueDate(today(), days), assigneeId: assignee?.role === 'admin' ? assigneeId : null } })
  }
}
