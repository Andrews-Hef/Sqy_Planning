import type { JournalType } from '@rassemble/shared'
import { Button } from '../../components/ui/Button'
import { Field, Input, Select } from '../../components/ui/Field'
import { fullName } from '../../lib/format'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { DELETED_AUTHORS, NO_FILTER, TYPE_OPTIONS, type FilterForm } from './journalUtils'

export function JournalFiltersForm({ value, onChange }: { value: FilterForm; onChange: (value: FilterForm) => void }) {
  const accounts = useAppStore((s) => s.accounts)
  const peopleById = usePeopleById()
  const authors = accounts
    .map((a) => {
      const person = peopleById.get(a.personId)
      return { id: a.id, name: person ? fullName(person) : a.email }
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  const set = (patch: Partial<FilterForm>) => onChange({ ...value, ...patch })

  return (
    <div className="grid gap-4 border-b border-line p-5 sm:grid-cols-2">
      <Field label="Type">
        <Select value={value.type} onChange={(e) => set({ type: e.target.value as JournalType | '' })}>
          <option value="">Tous les types</option>
          {TYPE_OPTIONS.map(([type, label]) => (
            <option key={type} value={type}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Auteur">
        <Select value={value.author} onChange={(e) => set({ author: e.target.value })}>
          <option value="">Tous les comptes</option>
          <option value={DELETED_AUTHORS}>Comptes supprimés</option>
          {authors.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Du">
        <Input type="date" value={value.firstDay} max={value.lastDay || undefined} onChange={(e) => set({ firstDay: e.target.value })} />
      </Field>
      <Field label="Au">
        <Input type="date" value={value.lastDay} min={value.firstDay || undefined} onChange={(e) => set({ lastDay: e.target.value })} />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <Button variant="ghost" size="sm" onClick={() => onChange(NO_FILTER)}>
          Effacer les filtres
        </Button>
      </div>
    </div>
  )
}
