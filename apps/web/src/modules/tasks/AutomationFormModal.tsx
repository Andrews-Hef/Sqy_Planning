import type { Automation, AutomationTrigger } from '@rassemble/shared'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Select } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import type { AutomationChanges } from '../../lib/api'
import { changesSince } from '../../lib/changes'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { AssigneeSelect } from './AssigneeSelect'
import { TRIGGERS, whenText } from './automationUtils'
import { TASK_LIMITS } from './taskUtils'

/** A rule to edit, or a new one. */
export type AutomationDraft = Automation | { id?: undefined }

interface Props {
  /** null: closed. */
  draft: AutomationDraft | null
  onClose: () => void
}

export function AutomationFormModal({ draft, onClose }: Props) {
  return (
    <Modal open={!!draft} onClose={onClose} title={draft?.id ? 'Modifier l’automatisation' : 'Nouvelle automatisation'}>
      {draft && <AutomationForm draft={draft} onClose={onClose} />}
    </Modal>
  )
}

function AutomationForm({ draft, onClose }: { draft: AutomationDraft; onClose: () => void }) {
  const forms = useAppStore((s) => s.forms)
  const addAutomation = useAppStore((s) => s.addAutomation)
  const updateAutomation = useAppStore((s) => s.updateAutomation)
  /** The rule as it was when the form opened. */
  const [initial] = useState(draft.id ? draft : undefined)
  const [trigger, setTrigger] = useState<AutomationTrigger>(initial?.trigger ?? 'newVisitor')
  const [formId, setFormId] = useState(initial?.formId ?? '')
  const [title, setTitle] = useState(initial?.title ?? '')
  const [days, setDays] = useState(initial?.days?.toString() ?? '')
  const [assigneeId, setAssigneeId] = useState(initial?.assigneeId ?? '')
  const { error, saving, save } = useSave()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const task = { title: title.trim(), days: days === '' ? undefined : Number(days), assigneeId: assigneeId || undefined }
    const write = (id: string) =>
      initial ? updateAutomation(initial.id, changesSince<Omit<AutomationChanges, 'active'>>(initial, task)) : addAutomation({ ...task, trigger, formId: trigger === 'formResponse' ? formId : undefined }, id)
    if (await save(write)) onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {initial ? (
        <p className="text-sm text-ink-soft">{whenText(initial, forms)}</p>
      ) : (
        <>
          <Field label="Quand">
            <Select value={trigger} onChange={(e) => setTrigger(e.target.value as AutomationTrigger)}>
              {Object.entries(TRIGGERS).map(([key, { label }]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          {trigger === 'formResponse' && (
            <Field label="Formulaire *">
              <Select required value={formId} onChange={(e) => setFormId(e.target.value)}>
                <option value="">{forms.length ? 'Choisir un formulaire…' : 'Aucun formulaire : créez-en un d’abord'}</option>
                {forms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.title}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </>
      )}
      <Field label="Créer la tâche *">
        <Input required maxLength={TASK_LIMITS.title} pattern=".*\S.*" title="Indiquez un titre" placeholder={`Ex. : ${TRIGGERS[trigger].example}`} value={title} onChange={(e) => setTitle(e.target.value)} />
        <span className="mt-1 block text-xs text-ink-soft">Le nom de la personne s’affiche avec la tâche.</span>
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Jours pour la faire">
          <Input type="number" inputMode="numeric" min={0} max={365} step={1} placeholder="Sans date limite" value={days} onChange={(e) => setDays(e.target.value)} />
        </Field>
        <Field label="Confiée à">
          <AssigneeSelect value={assigneeId} onChange={setAssigneeId} />
        </Field>
      </div>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          {initial ? 'Enregistrer' : 'Créer'}
        </Button>
      </div>
    </form>
  )
}
