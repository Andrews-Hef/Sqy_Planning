import { useId, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Select, Textarea } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { changesSince } from '../../lib/changes'
import { byLastName, fullName } from '../../lib/format'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import type { Group, GroupAccess, GroupCategory } from '@rassemble/shared'
import { GROUP_ACCESS, GROUP_CATEGORIES } from './groupMeta'

interface Props {
  open: boolean
  onClose: () => void
  group?: Group
  onSaved?: (groupId: string) => void
}

export function GroupFormModal({ open, onClose, group, onSaved }: Props) {
  return (
    <Modal open={open} onClose={onClose} title={group ? 'Modifier le groupe' : 'Nouveau groupe'}>
      {open && <GroupForm group={group} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  )
}

function GroupForm({ group: current, onClose, onSaved }: Omit<Props, 'open'>) {
  /** The group as it was when the form opened: `current` follows what others save meanwhile. */
  const [group] = useState(current)
  const people = useAppStore((s) => s.people)
  const addGroup = useAppStore((s) => s.addGroup)
  const updateGroup = useAppStore((s) => s.updateGroup)
  const accessHintId = useId()

  const [name, setName] = useState(group?.name ?? '')
  const [category, setCategory] = useState<GroupCategory>(group?.category ?? 'maison')
  const [description, setDescription] = useState(group?.description ?? '')
  const [leaderId, setLeaderId] = useState(group?.leaderId ?? '')
  const [schedule, setSchedule] = useState(group?.schedule ?? '')
  const [location, setLocation] = useState(group?.location ?? '')
  const [access, setAccess] = useState<GroupAccess>(group?.access ?? 'open')
  const [nameError, setNameError] = useState('')
  const { error, saving, save } = useSave()

  const sortedPeople = [...people].filter((p) => p.status !== 'inactif').sort(byLastName)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setNameError(name.trim() ? '' : 'Le nom du groupe est requis.')
    if (!name.trim()) return
    const input = {
      name: name.trim(),
      category,
      description: description.trim(),
      leaderId: leaderId || undefined,
      schedule: schedule.trim(),
      location: location.trim(),
      access,
    }
    const saved = await save(async (newId) => {
      if (group) await updateGroup(group.id, changesSince<Omit<Group, 'id' | 'memberIds'>>(group, input))
      const id = group?.id ?? (await addGroup(input, newId))
      onSaved?.(id)
    })
    if (saved) onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Nom *" error={nameError}>
        <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Groupe de maison — Part-Dieu" />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Catégorie">
          <Select value={category} onChange={(e) => setCategory(e.target.value as GroupCategory)}>
            {Object.entries(GROUP_CATEGORIES).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Responsable">
          <Select value={leaderId} onChange={(e) => setLeaderId(e.target.value)}>
            <option value="">— Aucun —</option>
            {sortedPeople.map((p) => (
              <option key={p.id} value={p.id}>
                {fullName(p)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Rencontres">
          <Input value={schedule} onChange={(e) => setSchedule(e.target.value)} placeholder="Mardi · 20:00" />
        </Field>
        <Field label="Lieu">
          <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Salle 2" />
        </Field>
      </div>
      <div>
        <Field label="Entrée dans le groupe">
          <Select value={access} onChange={(e) => setAccess(e.target.value as GroupAccess)} aria-describedby={accessHintId}>
            {Object.entries(GROUP_ACCESS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </Select>
        </Field>
        <p id={accessHintId} className="mt-1 text-xs text-ink-soft">
          {GROUP_ACCESS[access].hint}
        </p>
      </div>
      <Field label="Description">
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          {group ? 'Enregistrer' : 'Créer le groupe'}
        </Button>
      </div>
    </form>
  )
}
