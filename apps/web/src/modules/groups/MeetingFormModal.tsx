import { useSave } from '../../lib/useSave'
import type { Group, GroupMeeting } from '@rassemble/shared'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Select, Textarea } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { changesSince } from '../../lib/changes'
import type { MeetingInput } from '../../lib/api'
import { useAppStore } from '../../store/useAppStore'
import { formatMeetingDay, lastDate, MAX_OCCURRENCES } from './meetingUtils'

interface Props {
  open: boolean
  onClose: () => void
  group: Group
  /** Meeting to edit; omitted to create one or a series. */
  meeting?: GroupMeeting
}

export function MeetingFormModal({ open, onClose, group, meeting }: Props) {
  return (
    <Modal open={open} onClose={onClose} title={meeting ? 'Modifier la rencontre' : 'Nouvelle rencontre'}>
      {open && <MeetingForm onClose={onClose} group={group} meeting={meeting} />}
    </Modal>
  )
}

/** Nobody chose the day of one with the times of another, and a new day clears the answers. */
const LINKED: (keyof MeetingInput)[][] = [['date', 'startTime', 'endTime']]

function MeetingForm({ onClose, group, meeting: current }: Omit<Props, 'open'>) {
  /** The meeting as it was when the form opened. */
  const [meeting] = useState(current)
  const addGroupMeetings = useAppStore((s) => s.addGroupMeetings)
  const updateGroupMeeting = useAppStore((s) => s.updateGroupMeeting)

  const [date, setDate] = useState(meeting?.date ?? '')
  const [startTime, setStartTime] = useState(meeting?.startTime ?? '19:00')
  const [endTime, setEndTime] = useState(meeting?.endTime ?? '21:00')
  const [location, setLocation] = useState(meeting?.location ?? group.location)
  const [note, setNote] = useState(meeting?.note ?? '')
  const [everyWeeks, setEveryWeeks] = useState<0 | 1 | 2>(0)
  const [occurrences, setOccurrences] = useState(6)
  const { error, setError, saving, save } = useSave()

  const validCount = Number.isInteger(occurrences) && occurrences >= 2 && occurrences <= MAX_OCCURRENCES
  const answered = current ? current.counts.yes + current.counts.no + current.counts.maybe : 0

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!date || !startTime || !endTime) return setError('La date et les heures de début et de fin sont requises.')
    if (endTime <= startTime) return setError('L’heure de fin doit être après l’heure de début.')
    if (everyWeeks && !validCount) return setError(`Choisissez entre 2 et ${MAX_OCCURRENCES} rencontres.`)
    const input = { date, startTime, endTime, location: location.trim(), note: note.trim() }
    if (await save((id) => (meeting ? updateGroupMeeting(meeting, changesSince<MeetingInput>(meeting, input, LINKED)) : addGroupMeetings(group.id, { ...input, ...(everyWeeks && { everyWeeks, occurrences }) }, id)))) onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Date *">
          <Input autoFocus type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Début *">
          <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
        </Field>
        <Field label="Fin *">
          <Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
        </Field>
      </div>
      {meeting && answered > 0 && date !== meeting.date && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Changer la date efface les réponses déjà données : chacun devra répondre à nouveau.</p>
      )}
      <Field label="Lieu">
        <Input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={200} placeholder="Salle 2" />
      </Field>
      <Field label="Note">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Ex. Chacun apporte un plat" />
      </Field>
      {!meeting && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Répétition">
            <Select value={everyWeeks} onChange={(e) => setEveryWeeks(Number(e.target.value) as 0 | 1 | 2)}>
              <option value={0}>Une seule fois</option>
              <option value={1}>Chaque semaine</option>
              <option value={2}>Toutes les deux semaines</option>
            </Select>
          </Field>
          {everyWeeks > 0 && (
            <Field label="Nombre de rencontres">
              <Input type="number" min={2} max={MAX_OCCURRENCES} value={occurrences || ''} onChange={(e) => setOccurrences(Number(e.target.value))} />
            </Field>
          )}
          {everyWeeks > 0 && date && validCount && (
            <p className="text-sm text-ink-soft sm:col-span-2">
              Dernière rencontre : {formatMeetingDay(lastDate(date, everyWeeks, occurrences)).toLowerCase()}. Chacune reste modifiable seule.
            </p>
          )}
        </div>
      )}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          {meeting ? 'Enregistrer' : everyWeeks ? 'Créer les rencontres' : 'Créer la rencontre'}
        </Button>
      </div>
    </form>
  )
}
