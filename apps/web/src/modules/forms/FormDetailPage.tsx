import type { Form } from '@rassemble/shared'
import { Download, Lock, Pencil, Send, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { BackLink } from '../../components/ui/BackLink'
import { Badge } from '../../components/ui/Badge'
import { Button, ButtonLink } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { api } from '../../lib/api'
import { fileSlug } from '../../lib/download'
import { formatDateYear, plural, todayIn } from '../../lib/format'
import { useCsvExport } from '../../lib/useCsvExport'
import { useAppStore } from '../../store/useAppStore'
import { FormNotFound } from './FormNotFound'
import { FormResults } from './FormResults'
import { countOf, removalQuestion, statusOf, withLossConfirmed } from './formUtils'

/** Admin: a form, its state and its responses. */
export function FormDetailPage() {
  const { formId } = useParams()
  const form = useAppStore((s) => s.forms.find((f) => f.id === formId))
  const responses = useAppStore((s) => countOf(s.formCounts, formId ?? ''))
  const today = todayIn(useAppStore((s) => s.timeZone))
  if (!form) return <FormNotFound />
  const status = statusOf(form, today)

  return (
    <>
      <BackLink to="/forms">Formulaires</BackLink>
      <Card className="mb-6 p-5">
        <Badge tone={status.tone}>{status.label}</Badge>
        <h1 className="mt-2 text-2xl font-bold tracking-tight break-words">{form.title}</h1>
        <p className="mt-1 text-sm text-ink-soft">
          {plural(form.questions.length, 'question')} · {plural(responses, 'réponse')}
          {form.deadline && ` · jusqu’au ${formatDateYear(form.deadline)}`}
        </p>
        {form.intro && <p className="mt-3 text-sm break-words whitespace-pre-line">{form.intro}</p>}
        <FormActions form={form} responses={responses} />
      </Card>
      <FormResults form={form} />
    </>
  )
}

function FormActions({ form, responses }: { form: Form; responses: number }) {
  const setFormOpen = useAppStore((s) => s.setFormOpen)
  const removeForm = useAppStore((s) => s.removeForm)
  const navigate = useNavigate()
  const { exporting, exportCsv } = useCsvExport(() => api.forms.exportCsv(form.id), `formulaire-${fileSlug(form.title)}`)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const run = async (action: () => Promise<unknown>) => {
    setError('')
    setBusy(true)
    try {
      await action()
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }
  const remove = async () => {
    if (!confirm(removalQuestion(form, responses))) return
    if (await withLossConfirmed((loss) => removeForm(form.id, loss), confirm, responses)) navigate('/forms', { replace: true })
  }

  return (
    <>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {form.status === 'open' ? (
          <Button className="min-h-11" variant="secondary" disabled={busy} onClick={() => void run(() => setFormOpen(form.id, false))}>
            <Lock className="size-4" /> Fermer
          </Button>
        ) : (
          <Button className="min-h-11" disabled={busy || form.questions.length === 0} onClick={() => void run(() => setFormOpen(form.id, true))}>
            <Send className="size-4" /> {form.status === 'draft' ? 'Ouvrir aux membres' : 'Rouvrir'}
          </Button>
        )}
        <ButtonLink variant="secondary" to={`/forms/${form.id}/edit`}>
          <Pencil className="size-4" /> Modifier
        </ButtonLink>
        {responses > 0 && (
          <Button className="min-h-11" variant="secondary" disabled={exporting} onClick={exportCsv}>
            <Download className="size-4" /> Exporter (CSV)
          </Button>
        )}
        <Button className="min-h-11" variant="danger" disabled={busy} onClick={() => void run(remove)}>
          <Trash2 className="size-4" /> Supprimer
        </Button>
      </div>
      {form.status === 'draft' && <p className="mt-3 text-sm text-ink-soft">Les membres ne voient pas ce brouillon. Une fois ouvert, le formulaire apparaît sur l’accueil de leur portail.</p>}
      {error && <ErrorMessage className="mt-3">{error}</ErrorMessage>}
    </>
  )
}
