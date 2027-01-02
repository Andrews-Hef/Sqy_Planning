import type { CustomField, CustomFieldType, CustomValue } from '@rassemble/shared'
import { useId, type ReactNode } from 'react'
import { CheckboxChips } from '../../components/ui/CheckboxChips'
import { Field, Input, Select } from '../../components/ui/Field'
import { cn } from '../../lib/format'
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
        {fields.map(({ type, ...f }) =>
          type === 'choices' ? (
            <ChoicesInput key={f.id} label={f.name} options={f.options} value={values[f.id]} onChange={(value) => onChange({ type, ...f }, value)} className="sm:col-span-2" />
          ) : (
            <Field key={f.id} label={f.name} error={errors[f.id]} className="min-w-0 break-words">
              <CustomFieldInput field={{ type, options: f.options }} value={values[f.id]} onChange={(value) => onChange({ type, ...f }, value)} />
            </Field>
          ),
        )}
      </div>
    </fieldset>
  )
}

interface ChoicesInputProps {
  label: string
  options: CustomField['options']
  value: CustomValue | undefined
  onChange: (value: string[]) => void
  help?: ReactNode
  error?: string
  className?: string
}

/** Several choices, with their legend. Also used by the questions of a form. */
export function ChoicesInput({ label, options, value, onChange, help, error, className }: ChoicesInputProps) {
  const errorId = useId()
  return (
    <fieldset aria-describedby={error && errorId} className={cn('min-w-0 break-words', className)}>
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <CheckboxChips choices={options} selected={Array.isArray(value) ? value : []} onChange={onChange} />
      {help}
      {error && (
        <p id={errorId} role="alert" className="mt-1 text-xs text-red-600">
          {error}
        </p>
      )}
    </fieldset>
  )
}

/** The control of one type of value, also used by the questions of a form. Several choices: ChoicesInput. */
export function CustomFieldInput({ field, value, onChange }: { field: Pick<CustomField, 'options'> & { type: Exclude<CustomFieldType, 'choices'> }; value: CustomValue | undefined; onChange: (value: CustomValue | undefined) => void }) {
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
