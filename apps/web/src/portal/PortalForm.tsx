import type { Form, FormResponse } from '@rassemble/shared'
import { CheckCircle2, ClipboardList, Trash2 } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { moduleById } from '../app/modules'
import { AccentZone } from '../components/ui/AccentZone'
import { BackLink } from '../components/ui/BackLink'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { EmptyState } from '../components/ui/PageHeader'
import { formatDateYear } from '../lib/format'
import { useSave } from '../lib/useSave'
import { answerErrors, toAnswers, valuesOf } from '../modules/forms/formUtils'
import { useAppStore } from '../store/useAppStore'
import { FormQuestionInput } from './FormQuestionInput'
import { useOpenForms } from './useOpenForms'

/** A member answers a form, changes their response or takes it back. */
export function PortalForm() {
  const { formId } = useParams()
  const form = useOpenForms().find((f) => f.id === formId)
  const response = useAppStore((s) => s.formResponses.find((r) => r.formId === formId))
  return (
    <AccentZone color={moduleById('forms').color} className="space-y-4">
      <BackLink to="/portal">Accueil</BackLink>
      {form ? (
        <AnswerForm key={form.id} form={form} response={response} />
      ) : (
        <Card>
          <EmptyState page icon={<ClipboardList className="size-6" />} title="Ce formulaire n’est pas ouvert">
            Si vous y avez déjà répondu, votre réponse figure dans vos données, à télécharger depuis l’accueil.
          </EmptyState>
        </Card>
      )}
    </AccentZone>
  )
}

function AnswerForm({ form, response }: { form: Form; response?: FormResponse }) {
  const respondToForm = useAppStore((s) => s.respondToForm)
  const withdrawFormResponse = useAppStore((s) => s.withdrawFormResponse)
  const [values, setValues] = useState(() => valuesOf(response))
  const [firstRevision, setFirstRevision] = useState(form.revision)
  const [tried, setTried] = useState(false)
  const [done, setDone] = useState('')
  const { error, setError, saving, save } = useSave()
  const element = useRef<HTMLFormElement>(null)
  const errors = tried ? answerErrors(form.questions, values) : {}
  const until = form.deadline ? `jusqu’au ${formatDateYear(form.deadline)}` : 'tant que le formulaire est ouvert'

  const run = async (action: () => Promise<void>, message: string) => {
    setDone('')
    if (!(await save(action))) return
    setTried(false)
    setFirstRevision(form.revision)
    setDone(message)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setTried(true)
    const wrong = answerErrors(form.questions, values)
    const first = form.questions.find((q) => wrong[q.id])
    if (first) {
      setDone('')
      element.current?.querySelector<HTMLElement>(`[data-question="${first.id}"] :is(input, select, textarea)`)?.focus()
      return
    }
    const answers = toAnswers(form.questions, values)
    if (!answers.length) return setError('Répondez à au moins une question.')
    void run(() => respondToForm(form, answers), `Réponse enregistrée. Vous pouvez la modifier ${until}.`)
  }
  const withdraw = () => {
    if (!confirm(`Retirer votre réponse à « ${form.title} » ? Elle sera effacée.`)) return
    void run(async () => {
      await withdrawFormResponse(form.id)
      setValues({})
    }, 'Votre réponse est retirée.')
  }

  return (
    <Card className="p-5">
      <h1 className="text-xl font-bold break-words">{form.title}</h1>
      {form.intro && <p className="mt-2 text-sm break-words whitespace-pre-line">{form.intro}</p>}
      <p className="mt-2 text-sm text-ink-soft">
        {response ? `Vous avez répondu. Vous pouvez modifier ou retirer votre réponse ${until}.` : `Vous pouvez répondre ${until}.`} Les administrateurs et les responsables des formulaires lisent les réponses, avec votre nom.
      </p>
      <form ref={element} onSubmit={submit} noValidate className="mt-5 space-y-5">
        {form.questions.map((q) => (
          <FormQuestionInput
            key={q.id}
            question={q}
            value={values[q.id]}
            error={errors[q.id]}
            onChange={(value) => {
              setDone('')
              setValues((v) => ({ ...v, [q.id]: value }))
            }}
          />
        ))}
        {form.questions.some((q) => q.required) && <p className="text-xs text-ink-soft">* Réponse obligatoire</p>}
        {form.revision !== firstRevision && (
          <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Les questions viennent de changer. Relisez vos réponses avant de les envoyer.
          </p>
        )}
        {error && <ErrorMessage>{error}</ErrorMessage>}
        {done && (
          <p role="status" className="flex items-center gap-2 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
            <CheckCircle2 className="size-4 shrink-0" aria-hidden /> {done}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          {response && (
            <Button variant="danger" disabled={saving} onClick={withdraw}>
              <Trash2 className="size-4" /> Retirer ma réponse
            </Button>
          )}
          <Button type="submit" disabled={saving}>
            {response ? 'Enregistrer' : 'Envoyer ma réponse'}
          </Button>
        </div>
      </form>
    </Card>
  )
}
