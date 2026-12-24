import type { CustomField, CustomValue } from '@rassemble/shared'
import { Field, Input, Select } from '../../components/ui/Field'
import { DAY_MAX, DAY_MIN, TEXT_MAX, type CustomValues } from './customFields'

interface Props {
  fields: CustomField[]
  values: CustomValues
  /** By field id. */
  errors: Record<string, string>
  onChange: (field: CustomField, value: CustomValue | undefined) => void
}

/** The custom fields in the form of a fiche. */
export function CustomFieldInputs({ fields, values, errors, onChange }: Props) {
  return (
    <fieldset>
      <legend className="mb-3 text-sm font-semibold">Champs personnalisés</legend>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {fields.map((f) => (
          <Field key={f.id} label={f.name} error={errors[f.id]} className="min-w-0 break-words">
            <CustomFieldInput field={f} value={values[f.id]} onChange={(value) => onChange(f, value)} />
          </Field>
        ))}
      </div>
    </fieldset>
  )
}

/** The control of one type of value, also used by the questions of a form. */
export function CustomFieldInput({ field, value, onChange }: { field: Pick<CustomField, 'type' | 'options'>; value: CustomValue | undefined; onChange: (value: CustomValue | undefined) => void }) {
  const text = typeof value === 'string' ? value : ''
  switch (field.type) {
    case 'text':
      return <Input value={text} maxLength={TEXT_MAX} onChange={(e) => onChange(e.target.value)} />
    case 'date':
      return <Input type="date" value={text} min={DAY_MIN} max={DAY_MAX} onChange={(e) => onChange(e.target.value)} />
    case 'boolean':
      return (
        <Select value={value === undefined ? '' : String(value)} onChange={(e) => onChange(e.target.value ? e.target.value === 'true' : undefined)}>
          <option value="">Non renseigné</option>
          <option value="true">Oui</option>
          <option value="false">Non</option>
        </Select>
      )
    case 'choice':
      return (
        <Select value={text} onChange={(e) => onChange(e.target.value || undefined)}>
          <option value="">Non renseigné</option>
          {field.options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </Select>
      )
  }
}
