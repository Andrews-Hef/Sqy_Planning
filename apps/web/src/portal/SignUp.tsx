import type { CalendarEvent, Registration } from '@rassemble/shared'
import { Ticket } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { Field, Input, Select } from '../components/ui/Field'
import { formatShortDate, plural } from '../lib/format'
import { useSave } from '../lib/useSave'
import { registrationOpen, seatsLabel, wouldWait } from '../modules/calendar/calendarUtils'
import { useAppStore } from '../store/useAppStore'
import { MyPlaces } from './MyPlaces'

/** Whether there is something to show about signing up: the form, or the place I already have. */
export function useSignUp(days: CalendarEvent[]): boolean {
  const mine = useAppStore((s) => s.registrations.some((r) => r.personId === s.currentUserId && days.some((d) => d.id === r.eventId)))
  return mine || days.some((d) => d.registration)
}

/** My place at an event: take one, or give it back. See useSignUp. */
export function SignUp({ event }: { event: CalendarEvent }) {
  const mine = useAppStore((s) => s.registrations.find((r) => r.eventId === event.id && r.personId === s.currentUserId))
  if (mine) return <MyRegistration event={event} registration={mine} />
  return <SignUpForm event={event} />
}

export function MyRegistration({ event, registration }: { event: CalendarEvent; registration: Registration }) {
  const cancelRegistration = useAppStore((s) => s.cancelRegistration)
  const waiting = registration.status === 'waitlist'
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <Badge tone={waiting ? 'amber' : 'green'}>{waiting ? 'Liste d’attente' : 'Inscription confirmée'}</Badge>
      <span className="min-w-0 text-ink-soft">
        {plural(registration.seats, 'place')}
        {registration.answer && ` · ${registration.answer}`}
      </span>
      <MyPlaces registrationId={registration.id} />
      {waiting && <span className="w-full text-xs text-ink-soft">Votre inscription sera confirmée automatiquement si une place se libère.</span>}
      <Button
        variant="secondary"
        size="sm"
        className="ml-auto"
        aria-label={`Annuler mon inscription : ${event.title}`}
        onClick={() => confirm(`Annuler votre inscription à « ${event.title} » ?`) && cancelRegistration(registration.id)}
      >
        Annuler mon inscription
      </Button>
    </div>
  )
}

/** How many of us; nothing to choose when one can only come alone. */
export function SeatsField({ max, value, onChange }: { max: number; value: number; onChange: (seats: number) => void }) {
  if (max <= 1) return null
  return (
    <Field label="Nombre de personnes" className="w-44">
      <Select value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
          <option key={n} value={n}>
            {n === 1 ? '1 (moi seul)' : `${n} (moi + ${n - 1})`}
          </option>
        ))}
      </Select>
    </Field>
  )
}

function SignUpForm({ event }: { event: CalendarEvent }) {
  const register = useAppStore((s) => s.register)
  const timeZone = useAppStore((s) => s.timeZone)
  const settings = event.registration!
  const [seats, setSeats] = useState(1)
  const [answer, setAnswer] = useState('')
  const { error, saving, save } = useSave()
  const full = wouldWait(settings, seats)

  if (!registrationOpen(event, timeZone)) {
    return <p className="text-sm text-ink-soft">Les inscriptions sont closes.</p>
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void save((id) => register(event.id, { seats, answer: answer.trim() }, id))
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <Ticket className="size-4 text-(--accent)" />
        <span className="font-medium">{seatsLabel(settings)}</span>
        {settings.deadline && <span className="text-ink-soft">· jusqu’au {formatShortDate(settings.deadline)}</span>}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <SeatsField max={settings.maxPerSignup} value={seats} onChange={setSeats} />
        {settings.question && (
          <Field label={settings.question} className="min-w-48 flex-1">
            <Input value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={500} />
          </Field>
        )}
        <Button type="submit" variant={full ? 'secondary' : 'primary'} disabled={saving}>
          {full ? 'Rejoindre la liste d’attente' : 'Je m’inscris'}
        </Button>
      </div>
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </form>
  )
}
