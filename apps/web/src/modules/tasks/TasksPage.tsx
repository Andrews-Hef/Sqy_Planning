import type { Task } from '@rassemble/shared'
import { ListChecks, Plus, Zap } from 'lucide-react'
import { useState } from 'react'
import { Button, ButtonLink } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { todayIn } from '../../lib/churchTime'
import { useHistory } from '../../lib/useHistory'
import { useAppStore } from '../../store/useAppStore'
import { TaskFormModal, type TaskDraft } from './TaskFormModal'
import { TaskList } from './TaskList'
import { groupTasks } from './taskUtils'

export function TasksPage() {
  const tasks = useAppStore((s) => s.tasks)
  const history = useHistory('tasks')
  const today = todayIn(useAppStore((s) => s.timeZone))
  const [draft, setDraft] = useState<TaskDraft | null>(null)
  const { late, upcoming, undated, done } = groupTasks(tasks, today)

  return (
    <>
      <PageHeader
        title="Tâches"
        subtitle="Visibles des administrateurs seulement"
        actions={
          <>
            <ButtonLink to="/tasks/automations" variant="secondary">
              <Zap className="size-4" aria-hidden /> Automatisations
            </ButtonLink>
            <Button disabled={!history.ready} onClick={() => setDraft({})}>
              <Plus className="size-4" /> Nouvelle tâche
            </Button>
          </>
        }
      />

      {history.ready && tasks.length === 0 ? (
        <Card>
          <EmptyState icon={<ListChecks className="size-6" />} title="Aucune tâche">
            Notez ici ce qu’il y a à faire, pour vous ou pour un autre administrateur.
          </EmptyState>
        </Card>
      ) : (
        <div className="space-y-6">
          <Section title="En retard" tasks={late} today={today} onEdit={setDraft} />
          <Section title="À venir" tasks={upcoming} today={today} onEdit={setDraft} />
          <Section title="Sans date" tasks={undated} today={today} onEdit={setDraft} />
          {!history.ready && (
            <Card>
              <HistoryPending error={history.error} retry={history.retry} />
            </Card>
          )}
          {(history.ready || history.stale) && done.length > 0 && (
            <Card>
              <CardHeader title={`Faites (${done.length})`} />
              <TaskList tasks={[]} doneTasks={done} today={today} onEdit={setDraft} />
            </Card>
          )}
        </div>
      )}

      <TaskFormModal draft={draft} onClose={() => setDraft(null)} />
    </>
  )
}

/** Nothing at all when there is no task in it. */
function Section({ title, tasks, today, onEdit }: { title: string; tasks: Task[]; today: string; onEdit: (task: Task) => void }) {
  if (!tasks.length) return null
  return (
    <Card>
      <CardHeader title={`${title} (${tasks.length})`} />
      <TaskList tasks={tasks} today={today} onEdit={onEdit} />
    </Card>
  )
}
