import type { Task } from '@rassemble/shared'
import { Check, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge } from '../../components/ui/Badge'
import { IconButton } from '../../components/ui/Button'
import { cn, formatDateYear, fullName } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { TaskFormModal } from './TaskFormModal'
import { isLate } from './taskUtils'
import { useAdmins } from './useAdmins'

/** Rows of tasks, to tick, edit or delete. `today`: YYYY-MM-DD in the church's time zone. */
export function TaskList({ tasks, today }: { tasks: Task[]; today: string }) {
  const [editing, setEditing] = useState<Task | null>(null)
  return (
    <>
      <ul className="divide-y divide-line">
        {tasks.map((t) => (
          <TaskRow key={t.id} task={t} today={today} onEdit={() => setEditing(t)} />
        ))}
      </ul>
      <TaskFormModal draft={editing} onClose={() => setEditing(null)} />
    </>
  )
}

function TaskRow({ task, today, onEdit }: { task: Task; today: string; onEdit: () => void }) {
  const setTaskDone = useAppStore((s) => s.setTaskDone)
  const removeTask = useAppStore((s) => s.removeTask)
  const done = !!task.doneAt

  return (
    <li className="flex items-start gap-3 px-5 py-3">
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
        <TaskMeta task={task} today={today} />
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
function TaskMeta({ task, today }: { task: Task; today: string }) {
  const person = useAppStore((s) => s.people.find((p) => p.id === task.personId))
  const assignee = useAdmins().find((a) => a.id === task.assigneeId)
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
      <span>{assignee ? assignee.name : 'Sans responsable'}</span>
      {person && (
        <Link to={`/people/${person.id}`} className="font-medium text-(--accent) hover:underline">
          Concerne {fullName(person)}
        </Link>
      )}
    </div>
  )
}
