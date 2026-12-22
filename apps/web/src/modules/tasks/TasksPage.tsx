import type { Task } from '@rassemble/shared'
import { ListChecks, Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { todayIn } from '../../lib/churchTime'
import { useAppStore } from '../../store/useAppStore'
import { TaskFormModal, type TaskDraft } from './TaskFormModal'
import { TaskList } from './TaskList'
import { groupTasks } from './taskUtils'

/** Done tasks shown before « Tout afficher ». */
const DONE_SHOWN = 10

export function TasksPage() {
  const tasks = useAppStore((s) => s.tasks)
  const today = todayIn(useAppStore((s) => s.timeZone))
  const [draft, setDraft] = useState<TaskDraft | null>(null)
  const [allDone, setAllDone] = useState(false)
  const { late, upcoming, undated, done } = groupTasks(tasks, today)

  return (
    <>
      <PageHeader
        title="Tâches"
        subtitle="Visibles des administrateurs seulement"
        actions={
          <Button onClick={() => setDraft({})}>
            <Plus className="size-4" /> Nouvelle tâche
          </Button>
        }
      />

      {tasks.length === 0 ? (
        <Card>
          <EmptyState icon={<ListChecks className="size-6" />} title="Aucune tâche">
            Notez ici ce qu’il y a à faire, pour vous ou pour un autre administrateur.
          </EmptyState>
        </Card>
      ) : (
        <div className="space-y-6">
          <Section title="En retard" tasks={late} today={today} />
          <Section title="À venir" tasks={upcoming} today={today} />
          <Section title="Sans date" tasks={undated} today={today} />
          <Section title="Faites" tasks={allDone ? done : done.slice(0, DONE_SHOWN)} total={done.length} today={today} />
          {done.length > DONE_SHOWN && !allDone && (
            <Button variant="secondary" onClick={() => setAllDone(true)}>
              Tout afficher ({done.length} tâches faites)
            </Button>
          )}
        </div>
      )}

      <TaskFormModal draft={draft} onClose={() => setDraft(null)} />
    </>
  )
}

/** Nothing at all when there is no task in it. */
function Section({ title, tasks, total = tasks.length, today }: { title: string; tasks: Task[]; total?: number; today: string }) {
  if (!tasks.length) return null
  return (
    <Card>
      <CardHeader title={`${title} (${total})`} />
      <TaskList tasks={tasks} today={today} />
    </Card>
  )
}
