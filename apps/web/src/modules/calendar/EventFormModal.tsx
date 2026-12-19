import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Field, Input, Select, Textarea } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { useAppStore } from '../../store/useAppStore'
import type { EventCategory } from '@rassemble/shared'
import { EVENT_CATEGORIES } from './calendarUtils'

const pad = (n: number) => String(n).padStart(2, '0')
const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export function EventFormModal({ open, onClose, defaultDate }: { open: boolean; onClose: () => void; defaultDate?: Date }) {
  return (
    <Modal open={open} onClose={onClose} title="Nouvel événement">
      {open && <EventForm onClose={onClose} defaultDate={defaultDate ?? new Date()} />}
    </Modal>
  )
}

function EventForm({ onClose, defaultDate }: { onClose: () => void; defaultDate: Date }) {
  const addEvent = useAppStore((s) => s.addEvent)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<EventCategory>('communaute')
  const [date, setDate] = useState(toDateInput(defaultDate))
  const [time, setTime] = useState('19:00')
  const [duration, setDuration] = useState(90)
  const [location, setLocation] = useState('')
  const [description, setDescription] = useState('')
  const [checkInEnabled, setCheckInEnabled] = useState(true)
  const [error, setError] = useState('')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !date || !time) {
      setError('Le titre, la date et l’heure sont requis.')
      return
    }
    addEvent({
      title: title.trim(),
      category,
      start: new Date(`${date}T${time}`).toISOString(),
      durationMin: Math.max(0, duration),
      location: location.trim(),
      description: description.trim() || undefined,
      checkInEnabled,
    })
    onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Titre *">
        <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex. Soirée louange" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Catégorie">
          <Select value={category} onChange={(e) => setCategory(e.target.value as EventCategory)}>
            {Object.entries(EVENT_CATEGORIES)
              .filter(([k]) => k !== 'culte')
              .map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Lieu">
          <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Salle 2" />
        </Field>
        <Field label="Date">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Heure">
            <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
          <Field label="Durée (min)">
            <Input type="number" min={0} value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
          </Field>
        </div>
      </div>
      <Field label="Description">
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={checkInEnabled} onChange={(e) => setCheckInEnabled(e.target.checked)} className="size-4 accent-(--accent)" />
        Activer le pointage des présences (check-in)
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit">Créer l’événement</Button>
      </div>
    </form>
  )
}
