import type { Person } from '@rassemble/shared'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { todayIn } from '../../lib/churchTime'
import type { useHistory } from '../../lib/useHistory'
import { useAppStore } from '../../store/useAppStore'
import { TaskFormModal, type TaskDraft } from './TaskFormModal'
import { TaskList } from './TaskList'
import { groupTasks } from './taskUtils'

/** Tasks about a person, from their page (admins only): to do first, then done. */
export function PersonTasksCard({ person, history }: { person: Person; history: ReturnType<typeof useHistory> }) {
  const tasks = useAppStore((s) => s.tasks)
  const today = todayIn(useAppStore((s) => s.timeZone))
  const [draft, setDraft] = useState<TaskDraft | null>(null)
  const about = tasks.filter((t) => t.personId === person.id)
  const { late, upcoming, undated, done } = groupTasks(about, today)
  const open = [...late, ...upcoming, ...undated]
  const completed = history.ready || history.stale ? done : []

  return (
    <Card>
      <CardHeader
        title="Tâches"
        subtitle="Visibles des administrateurs seulement"
        action={
          <Button size="sm" variant="secondary" className="shrink-0" aria-label="Ajouter une tâche" disabled={!history.ready} onClick={() => setDraft({ personId: person.id })}>
            <Plus className="size-4" /> Ajouter
          </Button>
        }
      />
      {!history.ready && <HistoryPending error={history.error} retry={history.retry} />}
      {open.length || completed.length ? (
        <TaskList key={person.id} tasks={open} doneTasks={completed} today={today} onEdit={setDraft} />
      ) : history.ready && (
        <p className="px-5 py-6 text-center text-sm text-ink-soft">Aucune tâche à son sujet.</p>
      )}
      <TaskFormModal draft={draft} onClose={() => setDraft(null)} />
    </Card>
  )
}
