import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge } from '../components/ui/Badge'
import { Card } from '../components/ui/Card'
import { formatDateYear } from '../lib/format'
import { useAppStore } from '../store/useAppStore'
import { useOpenForms } from './useOpenForms'

/** The forms to answer now, with the state of the user's own response. */
export function OpenForms() {
  const forms = useOpenForms()
  const responses = useAppStore((s) => s.formResponses)
  return (
    <ul className="space-y-3">
      {forms.map((f) => (
        <li key={f.id}>
          <Link to={`/portal/forms/${f.id}`} className="block">
            <Card className="flex items-center gap-3 p-4 transition hover:-translate-y-0.5">
              <div className="min-w-0 flex-1">
                <p className="font-semibold break-words">{f.title}</p>
                {f.deadline && <p className="mt-0.5 text-sm text-ink-soft">Jusqu’au {formatDateYear(f.deadline)}</p>}
              </div>
              {responses.some((r) => r.formId === f.id) ? <Badge tone="green">Répondu</Badge> : <Badge tone="amber">À remplir</Badge>}
              <ChevronRight className="size-4 shrink-0 text-slate-300" aria-hidden />
            </Card>
          </Link>
        </li>
      ))}
    </ul>
  )
}
