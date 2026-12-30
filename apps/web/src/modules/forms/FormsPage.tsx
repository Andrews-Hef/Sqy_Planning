import { ChevronRight, ClipboardList, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge } from '../../components/ui/Badge'
import { ButtonLink } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { todayIn } from '../../lib/churchTime'
import { formatDateYear, plural } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { countOf, statusOf } from './formUtils'

/** Admin: every form, the latest first. */
export function FormsPage() {
  const forms = useAppStore((s) => s.forms)
  const counts = useAppStore((s) => s.formCounts)
  const today = todayIn(useAppStore((s) => s.timeZone))

  return (
    <>
      <PageHeader
        title="Formulaires"
        subtitle="Des questions posées aux membres, qui y répondent depuis leur portail"
        actions={
          <ButtonLink to="/forms/new">
            <Plus className="size-4" /> Nouveau formulaire
          </ButtonLink>
        }
      />
      <Card>
        {forms.length === 0 ? (
          <EmptyState icon={<ClipboardList className="size-6" />} title="Aucun formulaire">
            Créez-en un : il reste en brouillon tant que vous ne l’ouvrez pas.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {forms.map((f) => {
              const status = statusOf(f, today)
              return (
                <li key={f.id}>
                  <Link to={`/forms/${f.id}`} className="flex items-center gap-3 px-5 py-4 transition hover:bg-(--accent)/5">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                        <span className="min-w-0 break-words">{f.title}</span> <Badge tone={status.tone}>{status.label}</Badge>
                      </p>
                      <p className="mt-0.5 text-sm text-ink-soft">
                        {plural(f.questions.length, 'question')} · {plural(countOf(counts, f.id), 'réponse')}
                        {f.deadline && ` · jusqu’au ${formatDateYear(f.deadline)}`}
                      </p>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-slate-300" aria-hidden />
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </>
  )
}
