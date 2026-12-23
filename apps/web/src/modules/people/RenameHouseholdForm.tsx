import type { Household } from '@rassemble/shared'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { changesSince } from '../../lib/changes'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { HouseholdNameField } from './HouseholdFields'

export function RenameHouseholdForm({ household, onDone }: { household: Household; onDone: () => void }) {
  const renameHousehold = useAppStore((s) => s.renameHousehold)
  /** Its name when the form opened: `household` follows what others save meanwhile. */
  const [opened] = useState({ name: household.name })
  const [name, setName] = useState(opened.name)
  const { error, saving, save } = useSave()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (await save(() => renameHousehold(household.id, changesSince(opened, { name: name.trim() })))) onDone()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <HouseholdNameField value={name} onChange={setName} />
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
