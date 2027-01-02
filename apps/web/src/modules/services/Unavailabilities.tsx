import { CalendarOff, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button, IconButton } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input } from '../../components/ui/Field'
import { todayIn } from '../../lib/churchTime'
import { formatDateYear } from '../../lib/format'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'

const label = (start: string, end: string) => (start === end ? `Le ${formatDateYear(start)}` : `Du ${formatDateYear(start)} au ${formatDateYear(end)}`)

/**
 * A person's unavailabilities: list + add form. Used by members in their portal
 * (their own) and by admins on a person's page.
 */
export function Unavailabilities({ personId, intro }: { personId: string; intro?: string }) {
  const all = useAppStore((s) => s.unavailabilities)
  const addUnavailability = useAppStore((s) => s.addUnavailability)
  const removeUnavailability = useAppStore((s) => s.removeUnavailability)
  const timeZone = useAppStore((s) => s.timeZone)
  const [today] = useState(() => todayIn(timeZone))
  const [startDate, setStartDate] = useState(today)
  const [endDate, setEndDate] = useState(today)
  const [reason, setReason] = useState('')
  const { error, setError, saving, save } = useSave()

  // Past periods are kept in the database but not worth showing.
  const mine = all.filter((u) => u.personId === personId && u.endDate >= today)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!startDate || !endDate) return setError('Indiquez les deux dates.')
    if (endDate < startDate) return setError('La date de fin doit être après la date de début.')
    if (await save((id) => addUnavailability({ personId, startDate, endDate, reason: reason.trim() }, id))) setReason('')
  }

  return (
    <div className="@container space-y-4 text-sm">
      {intro && <p className="text-ink-soft">{intro}</p>}
      {mine.length === 0 ? (
        <p className="flex items-center gap-2 text-ink-soft">
          <CalendarOff className="size-4" /> Aucune indisponibilité à venir.
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line">
          {mine.map((u) => (
            <li key={u.id} className="flex items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{label(u.startDate, u.endDate)}</p>
                {u.reason && <p className="truncate text-xs text-ink-soft">{u.reason}</p>}
              </div>
              <IconButton aria-label={`Supprimer l’indisponibilité : ${label(u.startDate, u.endDate)}`} className="hover:text-red-600" onClick={() => removeUnavailability(u.id)}>
                <Trash2 className="size-4" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={submit} className="grid grid-cols-1 gap-3 @xl:grid-cols-[1fr_1fr_2fr_auto] @xl:items-end">
        <Field label="Du">
          <Input
            type="date"
            value={startDate}
            min={today}
            onChange={(e) => {
              setStartDate(e.target.value)
              if (endDate < e.target.value) setEndDate(e.target.value)
            }}
          />
        </Field>
        <Field label="Au">
          <Input type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
        </Field>
        <Field label="Raison (facultatif)">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Vacances, déplacement…" />
        </Field>
        <Button type="submit" disabled={saving}>
          <Plus className="size-4" /> Ajouter
        </Button>
      </form>
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </div>
  )
}
