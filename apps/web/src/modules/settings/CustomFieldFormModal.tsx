import type { CustomFieldInput } from '../../lib/api'
import { changesSince } from '../../lib/changes'
import { useSave } from '../../lib/useSave'
import type { CustomField, CustomFieldType } from '@rassemble/shared'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Select } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { useAppStore } from '../../store/useAppStore'
import { CustomFieldOptions } from './CustomFieldOptions'
import { CUSTOM_TYPE_LABEL, formError, hasChoices, NAME_MAX, toInput, type OptionDraft } from './customFieldForm'

interface Props {
  open: boolean
  onClose: () => void
  /** Field to edit, as it was when the form opened; omitted to add one. */
  field?: CustomField
}

export function CustomFieldFormModal({ open, onClose, field }: Props) {
  return (
    <Modal open={open} onClose={onClose} title={field ? 'Modifier le champ' : 'Nouveau champ'}>
      <CustomFieldForm onClose={onClose} field={field} />
    </Modal>
  )
}

function CustomFieldForm({ onClose, field }: Omit<Props, 'open'>) {
  const addCustomField = useAppStore((s) => s.addCustomField)
  const updateCustomField = useAppStore((s) => s.updateCustomField)
  const [name, setName] = useState(field?.name ?? '')
  const [type, setType] = useState<CustomFieldType>(field?.type ?? 'text')
  const [options, setOptions] = useState<OptionDraft[]>(() => field?.options.map((o) => ({ ...o, key: o.id })) ?? [])
  const { error, setError, saving, save } = useSave()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const problem = formError(name, type, options)
    setError(problem)
    if (problem) return
    const input = toInput(name, type, options)
    if (await save((id) => (field ? updateCustomField(field.id, changesSince<CustomFieldInput>(field, input)) : addCustomField({ ...input, type }, id)))) onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Nom *">
        <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_MAX} placeholder="Taille de t-shirt" />
      </Field>
      <Field label="Type">
        <Select value={type} disabled={!!field} onChange={(e) => setType(e.target.value as CustomFieldType)}>
          {Object.entries(CUSTOM_TYPE_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <span className="mt-1 block text-xs text-ink-soft">Le type ne change plus une fois le champ créé.</span>
      </Field>
      {hasChoices(type) && (
        <CustomFieldOptions
          options={options}
          onChange={setOptions}
          help="Renommer un choix garde les réponses déjà enregistrées. Un choix utilisé sur une fiche ne peut pas être retiré. Une liste enregistrée qui cherche un choix retiré ne s’affiche plus tant que son critère n’est pas corrigé."
        />
      )}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          {field ? 'Enregistrer' : 'Ajouter le champ'}
        </Button>
      </div>
    </form>
  )
}
