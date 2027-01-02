import type { Arrangement, Song } from '@rassemble/shared'
import { Pencil, Plus, Star, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Select } from '../../components/ui/Field'
import { changesSince } from '../../lib/changes'
import { useAppStore } from '../../store/useAppStore'
import { ArrangementForm } from './ArrangementForm'
import { ArrangementView } from './ArrangementView'
import { arrangementLabel } from './songArrangements'

/** A song's arrangements, for admins: read one, add, edit, delete, choose the default. */
export function ArrangementsPanel({ song }: { song: Song }) {
  const addArrangement = useAppStore((s) => s.addArrangement)
  const updateArrangement = useAppStore((s) => s.updateArrangement)
  const setDefaultArrangement = useAppStore((s) => s.setDefaultArrangement)
  const removeArrangement = useAppStore((s) => s.removeArrangement)
  const [selectedId, setSelectedId] = useState('')
  /** For an edit, the arrangement as it was when the form opened: `song` follows what others save meanwhile. */
  const [form, setForm] = useState<'new' | Arrangement | null>(null)
  const { arrangements } = song
  const current = arrangements.find((a) => a.id === selectedId) ?? arrangements[0]
  const isDefault = current?.id === arrangements[0]?.id

  const remove = () => {
    if (confirm(`Supprimer l’arrangement « ${current.name} » ? Les plans qui l’utilisent gardent leur tonalité et passent à l’arrangement par défaut.`)) removeArrangement(song.id, current.id)
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Arrangements</h3>
        <Button variant="secondary" size="sm" onClick={() => setForm('new')} disabled={form !== null}>
          <Plus className="size-4" /> Ajouter un arrangement
        </Button>
      </div>

      {form === 'new' && (
        <ArrangementForm
          names={arrangements.map((a) => a.name)}
          onCancel={() => setForm(null)}
          onSave={async (input, id) => {
            setSelectedId(await addArrangement(song.id, input, id))
            setForm(null)
          }}
        />
      )}
      {form !== null && form !== 'new' && (
        <ArrangementForm
          names={arrangements.map((a) => a.name)}
          key={form.id}
          initial={form}
          onCancel={() => setForm(null)}
          onSave={async (input) => {
            await updateArrangement(song.id, form.id, changesSince(form, input))
            setForm(null)
          }}
        />
      )}

      {form === null && current && (
        <>
          <Select aria-label="Arrangement affiché" value={current.id} onChange={(e) => setSelectedId(e.target.value)}>
            {arrangements.map((a, i) => (
              <option key={a.id} value={a.id}>
                {arrangementLabel(a)}
                {i === 0 ? ' (par défaut)' : ''}
              </option>
            ))}
          </Select>
          <ArrangementView arrangement={current} />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => setForm(current)}>
              <Pencil className="size-4" /> Modifier l’arrangement
            </Button>
            {!isDefault && (
              <Button variant="secondary" size="sm" onClick={() => setDefaultArrangement(song.id, current.id)}>
                <Star className="size-4" /> Choisir par défaut
              </Button>
            )}
            {arrangements.length > 1 && (
              <Button variant="danger" size="sm" onClick={remove}>
                <Trash2 className="size-4" /> Supprimer l’arrangement
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  )
}
