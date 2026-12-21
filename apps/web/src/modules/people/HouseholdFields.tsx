import type { HouseholdRole } from '@rassemble/shared'
import { Field, Input, Select } from '../../components/ui/Field'
import { HOUSEHOLD_ROLE_LABEL } from './householdUtils'

export function HouseholdNameField({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  return (
    <Field label="Nom du foyer">
      <Input required autoFocus maxLength={80} pattern=".*\S.*" title="Indiquez un nom" value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  )
}

interface RoleSelectProps {
  value: HouseholdRole
  onChange: (role: HouseholdRole) => void
  className?: string
  'aria-label'?: string
}

export function HouseholdRoleSelect({ value, onChange, ...rest }: RoleSelectProps) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value as HouseholdRole)} {...rest}>
      {Object.entries(HOUSEHOLD_ROLE_LABEL).map(([role, label]) => (
        <option key={role} value={role}>
          {label}
        </option>
      ))}
    </Select>
  )
}
