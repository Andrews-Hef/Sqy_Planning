import type { Resource, ResourceKind } from '@rassemble/shared'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Textarea } from '../../components/ui/Field'
import { changesSince } from '../../lib/changes'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'

/** `resource`: as it was when the form opened. */
export function ResourceForm({ resource, kind, onDone }: { resource?: Resource; kind: ResourceKind; onDone: () => void }) {
  const addResource = useAppStore((s) => s.addResource)
  const updateResource = useAppStore((s) => s.updateResource)
  const [name, setName] = useState(resource?.name ?? '')
  const [description, setDescription] = useState(resource?.description ?? '')
  const [capacity, setCapacity] = useState(resource?.capacity?.toString() ?? '')
  const [quantity, setQuantity] = useState(resource?.quantity ?? 1)
  const { error, saving, save } = useSave()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    const input = {
      name: name.trim(),
      kind,
      description: description.trim(),
      capacity: kind === 'room' && capacity ? Math.max(1, Number(capacity)) : undefined,
      quantity: kind === 'room' ? 1 : Math.max(1, quantity),
    }
    if (await save((id) => (resource ? updateResource(resource.id, changesSince<Omit<Resource, 'id'>>(resource, input)) : addResource(input, id)))) onDone()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Nom">
        <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required placeholder={kind === 'room' ? 'Salle 2' : 'Vidéoprojecteur'} />
      </Field>
      {kind === 'room' ? (
        <Field label="Capacité (personnes, facultatif)">
          <Input type="number" min={1} value={capacity} onChange={(e) => setCapacity(e.target.value)} />
        </Field>
      ) : (
        <Field label="Nombre d’exemplaires">
          <Input type="number" min={1} max={10000} value={quantity} onChange={(e) => setQuantity(Number(e.target.value) || 1)} />
        </Field>
      )}
      <Field label="Description (facultatif)">
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} placeholder={kind === 'room' ? 'Étage, équipements…' : 'Où le trouver, accessoires…'} />
      </Field>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onDone}>
          Annuler
        </Button>
        <Button type="submit" disabled={!name.trim() || saving}>
          {resource ? 'Enregistrer' : 'Ajouter'}
        </Button>
      </div>
    </form>
  )
}
