import type { Task } from '@rassemble/shared'
import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { moduleById } from '../../app/modules'
import { AccentZone } from '../../components/ui/AccentZone'
import { Card, CardHeader } from '../../components/ui/Card'
import { todayIn } from '../../lib/churchTime'
import { useAppStore } from '../../store/useAppStore'
import { useAuthStore } from '../../store/useAuthStore'
import { TaskFormModal } from './TaskFormModal'
import { TaskList } from './TaskList'
import { openTasks } from './taskUtils'

const SHOWN = 5

/** Home: what the signed-in admin has to do, the most urgent first. */
export function MyTasksCard({ className }: { className?: string }) {
  const tasks = useAppStore((s) => s.tasks)
  const today = todayIn(useAppStore((s) => s.timeZone))
  const me = useAuthStore((s) => s.session?.user.id)
  const [editing, setEditing] = useState<Task | null>(null)
  const mine = openTasks(
    tasks.filter((t) => t.assigneeId === me),
    today,
  )
  const others = mine.length - SHOWN

  return (
    <AccentZone color={moduleById('tasks').color} className={className}>
      <Card>
        <CardHeader
          title="Mes tâches"
          subtitle={others > 0 ? `Les ${SHOWN} plus urgentes sur ${mine.length}` : undefined}
          action={
            <Link to="/tasks" className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-(--accent) hover:underline">
              Toutes les tâches <ArrowRight className="size-4" />
            </Link>
          }
        />
        {mine.length ? <TaskList tasks={mine.slice(0, SHOWN)} today={today} onEdit={setEditing} /> : <p className="px-5 py-6 text-center text-sm text-ink-soft">Aucune tâche à faire pour vous.</p>}
      </Card>
      <TaskFormModal draft={editing} onClose={() => setEditing(null)} />
    </AccentZone>
  )
}
