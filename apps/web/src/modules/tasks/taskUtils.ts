import type { Account, PathwayFollowUp, Task } from '@rassemble/shared'
import { plural } from '../../lib/format'

/** Same limits as the API (CreateTaskDto). */
export const TASK_LIMITS = { title: 150, details: 2000 }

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

/** Nobody is in charge any more: the account was removed, or is no longer an admin's. Same rule for the tasks and the follow-ups of a pathway. */
export const withoutAssignee = <T extends { assigneeId?: string }>(items: T[], accountId: string) => items.map((t) => (t.assigneeId === accountId ? { ...t, assigneeId: undefined } : t))

const withoutAccountOf = <T extends { assigneeId?: string }>(items: T[], personId: string, accounts: Account[]) => {
  const account = accounts.find((a) => a.personId === personId)
  return account ? withoutAssignee(items, account.id) : items
}

/** The fiche was deleted, and its account with it: the tasks stay. */
export const withoutTaskPerson = (tasks: Task[], personId: string, accounts: Account[]) =>
  withoutAccountOf(tasks.map((t) => (t.personId === personId ? { ...t, personId: undefined } : t)), personId, accounts)

/** Same, but the follow-ups of a deleted fiche go with it. */
export const withoutFollowed = (followUps: PathwayFollowUp[], personId: string, accounts: Account[]) =>
  withoutAccountOf(followUps.filter((f) => f.personId !== personId), personId, accounts)

/** All tasks (open and done), once their history is ready. Of the follow-ups, those over matter for a fiche only: read with its history. */
interface Given {
  tasks: Task[]
  pathwayFollowUps: PathwayFollowUp[]
}

/** End of the question asked before an admin loses their role or access; empty when nothing is assigned to them. */
export function assigneeLossNotice({ tasks, pathwayFollowUps }: Given, accountId: string) {
  const n = tasks.filter((t) => t.assigneeId === accountId).length
  const followed = pathwayFollowUps.filter((f) => !f.outcome && f.assigneeId === accountId).length
  return (
    (n ? ` ${plural(n, 'tâche confiée à cette personne restera, sans responsable.', 'tâches confiées à cette personne resteront, sans responsable.')}` : '') +
    (followed ? ` ${plural(followed, 'suivi de parcours confié à cette personne restera, sans responsable.', 'suivis de parcours confiés à cette personne resteront, sans responsable.')}` : '')
  )
}

/** End of the question asked before a fiche is deleted. */
export function personRemovalNotice(given: Given & { accounts: Account[] }, personId: string) {
  const n = given.tasks.filter((t) => t.personId === personId).length
  const about = n ? ` ${plural(n, 'tâche qui la concerne restera, sans lien vers sa fiche : relisez son texte.', 'tâches qui la concernent resteront, sans lien vers sa fiche : relisez leur texte.')}` : ''
  const followed = given.pathwayFollowUps.some((f) => f.personId === personId) ? ' Ses parcours et leur historique seront effacés.' : ''
  const account = given.accounts.find((a) => a.personId === personId)
  return about + followed + (account ? ` Son accès à l’application sera supprimé.${assigneeLossNotice(given, account.id)}` : '')
}
