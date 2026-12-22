import type { Account, Task } from '@rassemble/shared'
import { dayFormatter } from '../../lib/format'

/** Same limits as the API (CreateTaskDto). */
export const TASK_LIMITS = { title: 150, details: 2000 }

/** Today (YYYY-MM-DD) on the church's clock, whatever the zone of this device. */
export const todayIn = (timeZone: string, now = new Date()) => dayFormatter(timeZone)(now.toISOString())

/** Late from the day after its due date, and only while it is to do. */
export const isLate = (task: Task, today: string) => !task.doneAt && !!task.dueDate && task.dueDate < today

const byCreation = (a: Task, b: Task) => a.createdAt.localeCompare(b.createdAt)
const byDueDate = (a: Task, b: Task) => (a.dueDate ?? '').localeCompare(b.dueDate ?? '') || byCreation(a, b)

export interface TaskGroups {
  late: Task[]
  /** Due today included. */
  upcoming: Task[]
  undated: Task[]
  /** Latest first. */
  done: Task[]
}

/** Every task is in exactly one group. */
export function groupTasks(tasks: Task[], today: string): TaskGroups {
  const open = tasks.filter((t) => !t.doneAt)
  return {
    late: open.filter((t) => isLate(t, today)).sort(byDueDate),
    upcoming: open.filter((t) => t.dueDate && !isLate(t, today)).sort(byDueDate),
    undated: open.filter((t) => !t.dueDate).sort(byCreation),
    done: tasks.filter((t) => t.doneAt).sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? '')),
  }
}

/** What is left to do, the most urgent first. */
export function openTasks(tasks: Task[], today: string): Task[] {
  const { late, upcoming, undated } = groupTasks(tasks, today)
  return [...late, ...upcoming, ...undated]
}

/** Nobody is in charge any more: the account was removed, or is no longer an admin's. */
export const withoutAssignee = (tasks: Task[], accountId: string) => tasks.map((t) => (t.assigneeId === accountId ? { ...t, assigneeId: undefined } : t))

/** The fiche was deleted, and its account with it: the tasks stay. */
export function withoutTaskPerson(tasks: Task[], personId: string, accounts: Account[]) {
  const account = accounts.find((a) => a.personId === personId)
  const unlinked = tasks.map((t) => (t.personId === personId ? { ...t, personId: undefined } : t))
  return account ? withoutAssignee(unlinked, account.id) : unlinked
}

const plural = (n: number, one: string, many: string) => (n > 1 ? `${n} ${many}` : `${n} ${one}`)

/** End of the question asked before an admin loses their role or access; empty when nothing is assigned to them. */
export function assigneeLossNotice(tasks: Task[], accountId: string) {
  const n = tasks.filter((t) => t.assigneeId === accountId).length
  return n ? ` ${plural(n, 'tâche confiée à cette personne restera, sans responsable.', 'tâches confiées à cette personne resteront, sans responsable.')}` : ''
}

/** End of the question asked before a fiche is deleted. */
export function personRemovalNotice(tasks: Task[], accounts: Account[], personId: string) {
  const n = tasks.filter((t) => t.personId === personId).length
  const about = n ? ` ${plural(n, 'tâche qui la concerne restera, sans lien vers sa fiche : relisez son texte.', 'tâches qui la concernent resteront, sans lien vers sa fiche : relisez leur texte.')}` : ''
  const account = accounts.find((a) => a.personId === personId)
  return about + (account ? assigneeLossNotice(tasks, account.id) : '')
}
