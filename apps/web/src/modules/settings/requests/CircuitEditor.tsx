import type { RequestCircuit, RequestDepartment, RequestStep } from '@rassemble/shared'
import { ArrowDown, ArrowUp, Plus, Trash2, TriangleAlert, X } from 'lucide-react'
import { Badge } from '../../../components/ui/Badge'
import { Button, IconButton } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Field, Input, Select, Textarea } from '../../../components/ui/Field'
import { byName } from '../../../lib/format'
import { activeRecipients, removeStep, REQUEST_LIMITS, wouldCreateCycle } from './requestSettingsRules'

interface CircuitProps {
  circuit: RequestCircuit
  departments: RequestDepartment[]
  activeIds: ReadonlySet<string>
  onChange: (circuit: RequestCircuit) => void
  onRemove: () => void
}

export function CircuitEditor({ circuit, departments, activeIds, onChange, onRemove }: CircuitProps) {
  const available = departments.filter((department) => !circuit.steps.some((step) => step.departmentId === department.id)).sort(byName)
  const name = (id: string) => departments.find((department) => department.id === id)?.name.trim() || 'Département sans nom'
  const withoutRecipients = circuit.steps.filter((step) => {
    const department = departments.find((d) => d.id === step.departmentId)
    return !department || !activeRecipients(department, activeIds).length
  })
  const editStep = (updated: RequestStep) => onChange({ ...circuit, steps: circuit.steps.map((step) => step.departmentId === updated.departmentId ? updated : step) })
  const moveStep = (index: number, direction: -1 | 1) => {
    const steps = [...circuit.steps]
    const target = index + direction
    steps[index] = circuit.steps[target]
    steps[target] = circuit.steps[index]
    onChange({ ...circuit, steps })
  }
  const addStep = (departmentId: string) => {
    if (!departmentId) return
    onChange({ ...circuit, steps: [...circuit.steps, { departmentId, questions: [], optional: false, requires: [] }] })
  }

  return (
    <Card className="min-w-0 space-y-5 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Circuit de demande</h2>
        <Badge tone={circuit.enabled ? 'green' : 'slate'}>{circuit.enabled ? 'Activé' : 'Brouillon'}</Badge>
      </div>
      <Field label="Nom du circuit">
        <Input value={circuit.name} maxLength={REQUEST_LIMITS.name} placeholder="Par ex. Organiser une rencontre" onChange={(e) => onChange({ ...circuit, name: e.target.value })} />
      </Field>
      <Field label="Description pour les membres">
        <Textarea value={circuit.description} maxLength={REQUEST_LIMITS.description} rows={2} placeholder="Dans quelles situations choisir ce circuit ?" onChange={(e) => onChange({ ...circuit, description: e.target.value })} />
      </Field>
      <label className="flex items-start gap-3 rounded-2xl border border-line p-3">
        <input type="checkbox" checked={circuit.enabled} onChange={(e) => onChange({ ...circuit, enabled: e.target.checked })} className="mt-1 size-4 shrink-0 accent-(--accent)" />
        <span>
          <span className="block text-sm font-semibold">Activer ce circuit dans le portail</span>
          <span className="mt-1 block text-xs text-ink-soft">Les membres pourront le choisir dès l’enregistrement.</span>
        </span>
      </label>
      {withoutRecipients.length > 0 && (
        <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">Les départements suivants n’ont aucun destinataire actif. Les membres ne pourront pas envoyer leurs volets de demande. {withoutRecipients.map((step) => name(step.departmentId)).join(' · ')}</span>
        </p>
      )}
      <section className="space-y-3 border-t border-line pt-4" aria-label="Étapes du circuit">
        <div>
          <h3 className="font-semibold">Étapes du circuit</h3>
          <p className="mt-1 text-sm text-ink-soft">Chaque département reçoit les réponses à ses propres questions. Les étapes sans prérequis se traitent en parallèle.</p>
        </div>
        {circuit.steps.map((step, index) => (
          <div className="space-y-4 rounded-2xl border border-line p-3 sm:p-4" key={step.departmentId}>
            <div className="flex flex-wrap items-start gap-2">
              <div className="min-w-0 flex-1">
                <h4 className="font-semibold break-words">{name(step.departmentId)}</h4>
                <p className="mt-1 text-xs text-ink-soft">{step.optional ? 'Le membre choisit ce volet' : 'Volet inclus systématiquement'}</p>
              </div>
              <div className="flex shrink-0 gap-0.5">
                <IconButton title="Monter l’étape" aria-label={`Monter l’étape ${name(step.departmentId)}`} disabled={index === 0} onClick={() => moveStep(index, -1)}><ArrowUp className="size-4" /></IconButton>
                <IconButton title="Descendre l’étape" aria-label={`Descendre l’étape ${name(step.departmentId)}`} disabled={index === circuit.steps.length - 1} onClick={() => moveStep(index, 1)}><ArrowDown className="size-4" /></IconButton>
                <IconButton title="Retirer l’étape" aria-label={`Retirer l’étape ${name(step.departmentId)}`} className="hover:text-red-600" onClick={() => onChange(removeStep(circuit, step.departmentId))}><Trash2 className="size-4" /></IconButton>
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={step.optional} className="size-4 shrink-0 accent-(--accent)" onChange={(e) => editStep({ ...step, optional: e.target.checked })} /> Étape facultative
            </label>
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-semibold">Questions propres au département</legend>
              {step.questions.length === 0 && <p className="text-xs text-ink-soft">Aucune question pour l’instant.</p>}
              {step.questions.map((question, questionIndex) => (
                <div className="flex items-end gap-1" key={questionIndex}>
                  <Field label={`Question ${questionIndex + 1}`} className="min-w-0 flex-1">
                    <Input value={question} maxLength={REQUEST_LIMITS.question} onChange={(e) => editStep({ ...step, questions: step.questions.map((value, i) => i === questionIndex ? e.target.value : value) })} placeholder="Saisir la question…" />
                  </Field>
                  <IconButton className="mb-1" aria-label={`Retirer la question ${questionIndex + 1} de ${name(step.departmentId)}`} title="Retirer la question" onClick={() => editStep({ ...step, questions: step.questions.filter((_, i) => i !== questionIndex) })}><X className="size-4" /></IconButton>
                </div>
              ))}
              <Button variant="secondary" size="sm" disabled={step.questions.length >= REQUEST_LIMITS.questions} onClick={() => editStep({ ...step, questions: [...step.questions, ''] })}><Plus className="size-4" aria-hidden /> Ajouter une question</Button>
            </fieldset>
            <fieldset className="space-y-2 border-t border-line pt-2">
              <legend className="text-sm font-semibold">Attendre la validation de</legend>
              {circuit.steps.length <= 1 ? <p className="text-xs text-ink-soft">Aucune autre étape dans le circuit.</p> : (
                <ul className="space-y-2">
                  {circuit.steps.filter((other) => other.departmentId !== step.departmentId).map((other) => {
                    const checked = step.requires.includes(other.departmentId)
                    const forbidden = !checked && wouldCreateCycle(circuit.steps, step.departmentId, other.departmentId)
                    return (
                      <li key={other.departmentId}>
                        <label className="flex items-start gap-2 text-sm">
                          <input type="checkbox" checked={checked} disabled={forbidden} className="mt-0.5 size-4 shrink-0 accent-(--accent)" onChange={() => editStep({ ...step, requires: checked ? step.requires.filter((id) => id !== other.departmentId) : [...step.requires, other.departmentId] })} />
                          <span className="break-words">{name(other.departmentId)}{forbidden && <span className="block text-xs text-ink-soft">Cette dépendance formerait une boucle.</span>}</span>
                        </label>
                      </li>
                    )
                  })}
                </ul>
              )}
              <p className="text-xs text-ink-soft">{step.requires.length ? 'Les étapes facultatives non choisies par le membre n’occasionnent aucune attente.' : 'Cette étape peut être traitée immédiatement.'}</p>
            </fieldset>
          </div>
        ))}
        <Field label="Ajouter une étape par département">
          <Select value="" disabled={!available.length || circuit.steps.length >= REQUEST_LIMITS.steps} onChange={(e) => addStep(e.target.value)}>
            <option value="">{circuit.steps.length >= REQUEST_LIMITS.steps ? 'Nombre maximal d’étapes atteint' : available.length ? 'Choisir un département…' : 'Aucun autre département disponible'}</option>
            {available.map((department) => <option key={department.id} value={department.id}>{name(department.id)}</option>)}
          </Select>
        </Field>
        {!departments.length && <p className="text-sm text-ink-soft">Créez un département dans l’onglet Départements pour ajouter une étape.</p>}
      </section>
      <div className="border-t border-line pt-4">
        <Button variant="danger" onClick={onRemove}><Trash2 className="size-4" aria-hidden /> Retirer ce circuit</Button>
      </div>
    </Card>
  )
}
