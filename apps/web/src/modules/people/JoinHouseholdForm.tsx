import type { Person } from '@rassemble/shared'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Select } from '../../components/ui/Field'
import { todayIn } from '../../lib/churchTime'
import { useSave } from '../../lib/useSave'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { HouseholdNameField, HouseholdRoleSelect } from './HouseholdFields'
import { householdMembers, suggestedRole } from './householdUtils'

/** Puts someone in a new household or an existing one. */
export function JoinHouseholdForm({ person, onDone }: { person: Person; onDone: () => void }) {
  const households = useAppStore((s) => s.households)
  const addHousehold = useAppStore((s) => s.addHousehold)
  const addHouseholdMembers = useAppStore((s) => s.addHouseholdMembers)
  const timeZone = useAppStore((s) => s.timeZone)
  const peopleById = usePeopleById()
  /** Empty: a new household. */
  const [householdId, setHouseholdId] = useState('')
  const [name, setName] = useState(`Foyer ${person.lastName}`)
  const [role, setRole] = useState(() => suggestedRole(person.birthdate, todayIn(timeZone)))
  const { error, saving, save } = useSave()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const members = [{ personId: person.id, role }]
    if (householdId) addHouseholdMembers(householdId, members)
    else if (!(await save((id) => addHousehold({ name: name.trim(), members }, id)))) return
    onDone()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {households.length > 0 && (
        <Field label="Foyer">
          <Select value={householdId} onChange={(e) => setHouseholdId(e.target.value)}>
            <option value="">Créer un nouveau foyer</option>
            {/* Two households may share a name: show who is in each. */}
            {households.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} ({householdMembers(h, peopleById).map((m) => m.person.firstName).join(', ')})
              </option>
            ))}
          </Select>
        </Field>
      )}
      {!householdId && <HouseholdNameField value={name} onChange={setName} />}
      <Field label={`Rôle de ${person.firstName}`}>
        <HouseholdRoleSelect value={role} onChange={setRole} />
      </Field>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onDone}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          Enregistrer
        </Button>
      </div>
    </form>
  )
}
