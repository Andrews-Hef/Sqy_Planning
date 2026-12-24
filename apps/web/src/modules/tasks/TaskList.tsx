import type { Person, Task } from '@rassemble/shared'
import { Check, Pencil, Trash2 } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { cn, formatDateYear, fullName, plural } from '../../lib/format'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { isLate } from './taskUtils'
import { useAdmins } from './useAdmins'

const DONE_BATCH = 10

/**
 * Rows of tasks, to tick, edit or delete. An optional history (latest first) is revealed in batches.
 * The page holds the window that edits: this list may disappear meanwhile, when somebody else ticks its last task.
 */
export function TaskList({ tasks, doneTasks = [], today, onEdit }: { tasks: Task[]; doneTasks?: Task[]; today: string; onEdit: (task: Task) => void }) {
  const [shown, setShown] = useState(DONE_BATCH)
  const listId = useId()
  const list = useRef<HTMLUListElement>(null)
  const more = useRef<HTMLButtonElement>(null)
  const nextFocus = useRef<number | 'more' | null>(null)
  const peopleById = usePeopleById()
  const admins = useAdmins()
  const visibleDone = Math.min(shown, doneTasks.length)
  const nextBatch = Math.min(DONE_BATCH, doneTasks.length - visibleDone)

  useLayoutEffect(() => {
    // Let keyboard users read the first added row, or return to the controls after reducing the list.
    const target = nextFocus.current
    nextFocus.current = null
    if (target === 'more') more.current?.focus()
    else if (target !== null) (list.current?.children.item(target) as HTMLLIElement | null)?.focus()
  }, [shown])

  return (
    <>
      <ul id={listId} ref={list} className="divide-y divide-line">
        {[...tasks, ...doneTasks.slice(0, visibleDone)].map((t) => (
          <TaskRow
            key={t.id}
            task={t}
            today={today}
            person={t.personId ? peopleById.get(t.personId) : undefined}
            assigneeName={admins.find((a) => a.id === t.assigneeId)?.name}
            onEdit={() => onEdit(t)}
          />
        ))}
      </ul>
      {doneTasks.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3">
          <p role="status" className="text-sm text-ink-soft">
            {visibleDone} sur {plural(doneTasks.length, 'tâche faite', 'tâches faites')}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {nextBatch > 0 && (
              <Button
                ref={more}
                variant="secondary"
                size="sm"
                aria-controls={listId}
                onClick={() => {
                  nextFocus.current = tasks.length + visibleDone
                  setShown((n) => n + DONE_BATCH)
                }}
              >
                Afficher {plural(nextBatch, 'tâche de plus', 'tâches de plus')}
              </Button>
            )}
            {visibleDone > DONE_BATCH && (
              <Button
                variant="ghost"
                size="sm"
                aria-controls={listId}
                onClick={() => {
                  nextFocus.current = 'more'
                  setShown(DONE_BATCH)
                }}
              >
                Réduire la liste
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  )
}

function TaskRow({ task, today, person, assigneeName, onEdit }: { task: Task; today: string; person?: Person; assigneeName?: string; onEdit: () => void }) {
  const setTaskDone = useAppStore((s) => s.setTaskDone)
  const removeTask = useAppStore((s) => s.removeTask)
  const done = !!task.doneAt

  return (
    <li aria-label={task.title} tabIndex={-1} className="flex items-start gap-3 px-5 py-3">
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={`${task.title} : faite`}
        title={done ? 'Rouvrir la tâche' : 'Marquer comme faite'}
        onClick={() => setTaskDone(task.id, !done)}
        className={cn(
          'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)',
          done ? 'border-(--accent) bg-(--accent) text-white' : 'border-slate-400 bg-white hover:border-(--accent)',
        )}
      >
        {done && <Check className="size-3.5" />}
      </button>
      <div className="min-w-0 flex-1 text-sm">
        <p className={cn('font-medium break-words', done && 'text-ink-soft line-through')}>{task.title}</p>
        {task.details && <p className="mt-0.5 break-words whitespace-pre-line text-ink-soft">{task.details}</p>}
        <TaskMeta task={task} today={today} person={person} assigneeName={assigneeName} />
      </div>
      <div className="flex shrink-0">
        <IconButton aria-label={`Modifier « ${task.title} »`} title="Modifier" onClick={onEdit}>
          <Pencil className="size-4" />
        </IconButton>
        <IconButton
          aria-label={`Supprimer « ${task.title} »`}
          title="Supprimer"
          className="hover:text-red-600"
          onClick={() => confirm(`Supprimer la tâche « ${task.title} » ?`) && removeTask(task.id)}
        >
          <Trash2 className="size-4" />
        </IconButton>
      </div>
    </li>
  )
}

/** Due date, who is in charge and who it is about. */
function TaskMeta({ task, today, person, assigneeName }: { task: Task; today: string; person?: Person; assigneeName?: string }) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-soft">
      {task.doneAt ? (
        <span>Faite le {formatDateYear(task.doneAt)}</span>
      ) : (
        task.dueDate && (
          <Badge tone={isLate(task, today) ? 'red' : 'slate'}>
            {isLate(task, today) ? `En retard : ${formatDateYear(task.dueDate)}` : task.dueDate === today ? 'Aujourd’hui' : `Pour le ${formatDateYear(task.dueDate)}`}
          </Badge>
        )
      )}
      <span className="min-w-0">{assigneeName ?? 'Sans responsable'}</span>
      {person && (
        <Link to={`/people/${person.id}`} className="min-w-0 font-medium text-(--accent) hover:underline">
          Concerne {fullName(person)}
        </Link>
      )}
    </div>
  )
}
