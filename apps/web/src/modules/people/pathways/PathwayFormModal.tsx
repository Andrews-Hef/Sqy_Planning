import type { Pathway } from '@rassemble/shared'
import { Plus } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { Button } from '../../../components/ui/Button'
import { ErrorMessage } from '../../../components/ui/ErrorMessage'
import { Field, Input, Select } from '../../../components/ui/Field'
import { Modal } from '../../../components/ui/Modal'
import type { PathwayInput } from '../../../lib/api'
import { changesSince } from '../../../lib/changes'
import { plural } from '../../../lib/format'
import { useSave } from '../../../lib/useSave'
import { useAppStore } from '../../../store/useAppStore'
import { moved } from '../../forms/formUtils'
import { draftError, LIMITS, newStep, removedSteps, targetOf, toInput, toRemoved, toStepDrafts, type Targets } from './pathwayUtils'
import { StepEditor } from './StepEditor'

interface Props {
  /** A pathway to change, 'new', or null: closed. */
  draft: Pathway | 'new' | null
  onClose: () => void
  onSaved: (id: string) => void
}

export function PathwayFormModal({ draft, ...rest }: Props) {
  return (
    <Modal open={!!draft} onClose={rest.onClose} title={draft === 'new' ? 'Nouveau parcours' : 'Modifier le parcours'} size="lg">
      {draft && <PathwayForm current={draft === 'new' ? undefined : draft} {...rest} />}
    </Modal>
  )
}

function PathwayForm({ current, onClose, onSaved }: Omit<Props, 'draft'> & { current?: Pathway }) {
  const { addPathway, updatePathway } = useAppStore.getState()
  // Up to date, unlike the steps: someone may enter a step while it is being removed here.
  const followUps = useAppStore((s) => s.pathwayFollowUps)
  // The pathway as it was opened, even if someone else changes it meanwhile: the API then refuses.
  const [pathway] = useState(current)
  const [name, setName] = useState(current?.name ?? '')
  const [steps, setSteps] = useState(() => toStepDrafts(current))
  const [targets, setTargets] = useState<Targets>({})
  const { error, setError, saving, save } = useSave()
  const addButton = useRef<HTMLButtonElement>(null)
  const removed = removedSteps(pathway, steps, followUps)
  const full = steps.length >= LIMITS.steps

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const problem = draftError(name, steps, removed, targets)
    setError(problem)
    if (problem) return
    const input = toInput(name, steps)
    await save(async (id) => {
      if (pathway) {
        const changes = changesSince<PathwayInput>(pathway, input)
        await updatePathway(pathway.id, { ...changes, ...(changes.steps && { removedSteps: toRemoved(removed, targets, steps) }) })
      } else await addPathway(input, id)
      onSaved(pathway?.id ?? id)
    })
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Nom du parcours *">
        <Input autoFocus value={name} maxLength={LIMITS.name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Étapes, dans l’ordre *</legend>
        <ol className="space-y-3">
          {steps.map((s, i) => (
            <li key={s.id}>
              <StepEditor
                step={s}
                number={i + 1}
                last={i === steps.length - 1}
                isNew={!pathway?.steps.some((x) => x.id === s.id)}
                onChange={(patch) => setSteps((all) => all.map((x) => (x.id === s.id ? { ...x, ...patch } : x)))}
                onMove={(direction) => setSteps((all) => moved(all, i, direction))}
                onRemove={() => {
                  setSteps((all) => all.filter((x) => x.id !== s.id))
                  addButton.current?.focus()
                }}
              />
            </li>
          ))}
        </ol>
        {/* Not `disabled` while full: it receives the focus when a step is removed. */}
        <Button ref={addButton} size="sm" variant="secondary" className="mt-3 aria-disabled:opacity-50" aria-disabled={full} onClick={() => !full && setSteps((all) => [...all, newStep()])}>
          <Plus className="size-4" /> Ajouter une étape
        </Button>
        {full && <p className="mt-2 text-xs text-ink-soft">{LIMITS.steps} étapes au plus.</p>}
        <p className="mt-2 text-xs text-ink-soft">Le délai est un conseil : passé ce nombre de jours, la personne est signalée en retard, rien de plus. Une étape retirée n’a plus de nom dans l’historique des personnes ; ses dates restent.</p>
      </fieldset>
      {removed
        .filter((r) => r.people > 0)
        .map(({ step, people }) => (
          <div key={step.id} className="rounded-lg bg-amber-50 p-3 text-amber-900">
            <Field label={`« ${step.name} » est retirée : ${plural(people, 'personne y est. La déplacer vers *', 'personnes y sont. Les déplacer vers *')}`}>
              <Select value={targetOf(targets, step.id, steps) ?? ''} onChange={(e) => setTargets((t) => ({ ...t, [step.id]: e.target.value }))}>
                <option value="">Choisir une étape…</option>
                {steps.map((s, i) => (
                  <option key={s.id} value={s.id}>
                    {s.name.trim() || `Étape ${i + 1}`}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        ))}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          {pathway ? 'Enregistrer' : 'Créer le parcours'}
        </Button>
      </div>
    </form>
  )
}
