import { Select } from '../../components/ui/Field'
import { useAdmins } from './useAdmins'

interface Props {
  /** Account of the admin in charge; empty: nobody. */
  value: string
  onChange: (accountId: string) => void
  disabled?: boolean
  className?: string
  /** Outside a Field. */
  'aria-label'?: string
}

/** The admin a task or a follow-up is given to. */
export function AssigneeSelect({ onChange, ...rest }: Props) {
  const admins = useAdmins()
  return (
    <Select {...rest} onChange={(e) => onChange(e.target.value)}>
      <option value="">Personne pour l’instant</option>
      {admins.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name}
        </option>
      ))}
    </Select>
  )
}
