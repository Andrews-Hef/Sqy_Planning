import { Field, Select } from '../../components/ui/Field'

interface TargetSelectProps {
  label: string
  none: string
  deleted: string
  options: { id: string; name: string }[]
  value: string
  onChange: (id: string) => void
}

/** Choice of a group, team or field. One that was deleted since stays visible, so that the criterion is not dropped unnoticed. */
export function TargetSelect({ label, none, deleted, options, value, onChange }: TargetSelectProps) {
  const isDeleted = !!value && !options.some((o) => o.id === value)
  return (
    <Field label={label} error={isDeleted ? 'Faites un autre choix ou retirez ce critère.' : undefined}>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{none}</option>
        {isDeleted && <option value={value}>{deleted}</option>}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </Select>
    </Field>
  )
}
