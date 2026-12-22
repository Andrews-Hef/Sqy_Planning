import type { Person } from '@rassemble/shared'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { todayIn } from '../../lib/churchTime'
import { useAppStore } from '../../store/useAppStore'
import { TaskFormModal, type TaskDraft } from './TaskFormModal'
import { TaskList } from './TaskList'
import { groupTasks } from './taskUtils'

/** Tasks about a person, from their page (admins only): to do first, then done. */
export function PersonTasksCard({ person }: { person: Person }) {
  const tasks = useAppStore((s) => s.tasks)
  const today = todayIn(useAppStore((s) => s.timeZone))
  const [draft, setDraft] = useState<TaskDraft | null>(null)
  const about = tasks.filter((t) => t.personId === person.id)
  const { late, upcoming, undated, done } = groupTasks(about, today)

  return (
    <Card>
      <CardHeader
        title="Tâches"
        subtitle="Visibles des administrateurs seulement"
        action={
          <Button size="sm" variant="secondary" className="shrink-0" onClick={() => setDraft({ personId: person.id })}>
            <Plus className="size-4" /> Ajouter
          </Button>
        }
      />
      {about.length ? (
        <TaskList key={person.id} tasks={[...late, ...upcoming, ...undated]} doneTasks={done} today={today} />
      ) : (
        <p className="px-5 py-6 text-center text-sm text-ink-soft">Aucune tâche à son sujet.</p>
      )}
      <TaskFormModal draft={draft} onClose={() => setDraft(null)} />
    </Card>
  )
}
