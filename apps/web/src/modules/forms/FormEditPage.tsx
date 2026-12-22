import type { Form } from '@rassemble/shared'
import { Plus } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { BackLink } from '../../components/ui/BackLink'
import { Button, ButtonLink } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Textarea } from '../../components/ui/Field'
import { PageHeader } from '../../components/ui/PageHeader'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { FormNotFound } from './FormNotFound'
import { countOf, draftError, draftInput, LIMITS, moved, newQuestion, toDraft, withLossConfirmed, type FormDraft, type QuestionDraft } from './formUtils'
import { QuestionEditor } from './QuestionEditor'

/** Admin: writes a new form, or changes an existing one. */
export function FormEditPage() {
  const { formId } = useParams()
  const form = useAppStore((s) => s.forms.find((f) => f.id === formId))
  if (formId && !form) return <FormNotFound />
  return (
    <>
      <BackLink to={form ? `/forms/${form.id}` : '/forms'}>{form ? 'Formulaire' : 'Formulaires'}</BackLink>
      <PageHeader title={form ? 'Modifier le formulaire' : 'Nouveau formulaire'} subtitle={form ? undefined : 'Il reste en brouillon, invisible des membres, tant que vous ne l’ouvrez pas.'} />
      <FormEditor key={formId} current={form} />
    </>
  )
}

function FormEditor({ current }: { current?: Form }) {
  const addForm = useAppStore((s) => s.addForm)
  const updateForm = useAppStore((s) => s.updateForm)
  const answered = useAppStore((s) => !!current && countOf(s.formCounts, current.id) > 0)
  const navigate = useNavigate()
  // The version being edited, even if someone else changes the form meanwhile: the API then refuses.
  const [form] = useState(current)
  // Kept between two tries: a form sent twice is created once.
  const [newId] = useState(() => crypto.randomUUID())
  const [draft, setDraft] = useState(() => toDraft(form))
  const { error, setError, saving, save } = useSave()
  const addButton = useRef<HTMLButtonElement>(null)
  const set = (patch: Partial<FormDraft>) => setDraft((d) => ({ ...d, ...patch }))
  const setQuestions = (change: (questions: QuestionDraft[]) => QuestionDraft[]) => setDraft((d) => ({ ...d, questions: change(d.questions) }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const problem = draftError(draft)
    setError(problem)
    if (problem) return
    const input = draftInput(draft)
    await save(async () => {
      if (!form) await addForm({ ...input, id: newId })
      // Giving up when told what would be erased: stay here, with everything typed.
      else if (!(await withLossConfirmed((confirmedLoss) => updateForm(form.id, { ...input, revision: form.revision, confirmedLoss }), confirm))) return
      navigate(`/forms/${form?.id ?? newId}`, { replace: true })
    })
  }

  return (
    <form onSubmit={submit} noValidate className="max-w-3xl space-y-6">
      <Card className="space-y-4 p-5">
        <Field label="Titre *">
          <Input autoFocus={!form} value={draft.title} maxLength={LIMITS.title} onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <Field label="Texte d’introduction">
          <Textarea rows={3} value={draft.intro} maxLength={LIMITS.intro} onChange={(e) => set({ intro: e.target.value })} />
        </Field>
        <Field label="Date limite pour répondre (ce jour compris)" className="max-w-xs">
          <Input type="date" value={draft.deadline} onChange={(e) => set({ deadline: e.target.value })} />
        </Field>
      </Card>

      <section className="space-y-4">
        <h2 className="font-semibold">Questions</h2>
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Ne demandez pas d’information sensible, comme la santé ou la situation familiale, sans que ce soit nécessaire. Tous les administrateurs lisent les réponses.</p>
        {answered && <p className="text-sm text-ink-soft">Des membres ont déjà répondu : le type des questions ne change plus. Renommer une question ou un choix garde les réponses.</p>}
        {draft.questions.length === 0 && <p className="text-sm text-ink-soft">Aucune question pour l’instant. Il en faut au moins une pour ouvrir le formulaire.</p>}
        <ol className="space-y-4">
          {draft.questions.map((q, i) => (
            <li key={q.key}>
              <QuestionEditor
                question={q}
                number={i + 1}
                last={i === draft.questions.length - 1}
                typeLocked={answered && !!q.id}
                onChange={(patch) => setQuestions((all) => all.map((x) => (x.key === q.key ? { ...x, ...patch } : x)))}
                onMove={(direction) => setQuestions((all) => moved(all, i, direction))}
                onRemove={() => {
                  setQuestions((all) => all.filter((x) => x.key !== q.key))
                  addButton.current?.focus()
                }}
              />
            </li>
          ))}
        </ol>
        {/* Not `disabled` while full: it receives the focus when a question is removed. */}
        <Button ref={addButton} variant="secondary" className="aria-disabled:opacity-50" aria-disabled={draft.questions.length >= LIMITS.questions} onClick={() => draft.questions.length < LIMITS.questions && setQuestions((all) => [...all, newQuestion(crypto.randomUUID())])}>
          <Plus className="size-4" /> Ajouter une question
        </Button>
        {draft.questions.length >= LIMITS.questions && <p className="text-sm text-ink-soft">{LIMITS.questions} questions au plus.</p>}
      </section>

      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <ButtonLink variant="secondary" to={form ? `/forms/${form.id}` : '/forms'}>
          Annuler
        </ButtonLink>
        <Button type="submit" className="min-h-11" disabled={saving}>
          {form ? 'Enregistrer' : 'Créer le brouillon'}
        </Button>
      </div>
    </form>
  )
}
