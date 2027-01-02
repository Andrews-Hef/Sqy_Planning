import type { CalendarEvent, Registration, RegistrationSettings } from '@rassemble/shared'
import { useState, type FormEvent } from 'react'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { Field, Input } from '../components/ui/Field'
import { cn, formatLongDate, formatTimes, plural } from '../lib/format'
import { useSave } from '../lib/useSave'
import { registrationOpen, wouldWait } from '../modules/calendar/calendarUtils'
import { useAppStore } from '../store/useAppStore'
import { MyPlaces } from './MyPlaces'
import { sameTimes } from './news'
import { SeatsField } from './SignUp'

const AT_ONCE = 10

/** An event that lasts several days: one box per day, and I come when I can. */
export function SeriesSignUp({ days }: { days: CalendarEvent[] }) {
  const registrations = useAppStore((s) => s.registrations)
  const me = useAppStore((s) => s.currentUserId)
  const timeZone = useAppStore((s) => s.timeZone)
  const registerAll = useAppStore((s) => s.registerAll)
  const [picked, setPicked] = useState<string[]>([])
  const [wanted, setWanted] = useState(1)
  const [answer, setAnswer] = useState('')
  const [showAll, setShowAll] = useState(false)
  const { error, saving, save } = useSave()

  const mine = new Map(registrations.filter((r) => r.personId === me).map((r) => [r.eventId, r]))
  const open = days.filter((d) => !mine.has(d.id) && registrationOpen(d, timeZone))
  // A day may have closed, or been taken on another device, since it was ticked.
  const chosen = open.filter((d) => picked.includes(d.id))
  const max = Math.min(...(chosen.length ? chosen : open).map((d) => d.registration!.maxPerSignup))
  const seats = Math.min(wanted, max)
  const waiting = chosen.filter((d) => wouldWait(d.registration!, seats))
  const question = (chosen.length ? chosen : open).find((d) => d.registration!.question)?.registration!.question
  const oneTime = sameTimes(days)
  const shown = showAll ? days : days.slice(0, AT_ONCE)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void save((id) => registerAll(chosen.map((d) => d.id), { seats, answer: question ? answer.trim() : '' }, id)).then((saved) => saved && setPicked([]))
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">{open.length ? 'Choisissez vos jours' : mine.size ? 'Vos jours' : 'Les inscriptions sont closes.'}</p>
        {open.length > 1 && (
          <Button variant="secondary" size="sm" onClick={() => setPicked(chosen.length === open.length ? [] : open.map((d) => d.id))}>
            {chosen.length === open.length ? 'Tout décocher' : 'Tout cocher'}
          </Button>
        )}
      </div>
      <ul className="divide-y divide-line rounded-2xl border border-line">
        {shown.map((day) => (
          <DayRow
            key={day.id}
            day={day}
            time={oneTime ? undefined : formatTimes(day.start, day.durationMin)}
            registration={mine.get(day.id)}
            open={open.includes(day)}
            checked={chosen.includes(day)}
            onCheck={(on) => setPicked((ids) => (on ? [...ids, day.id] : ids.filter((id) => id !== day.id)))}
          />
        ))}
      </ul>
      {days.length > shown.length && (
        <Button variant="secondary" size="sm" onClick={() => setShowAll(true)}>
          Voir les {days.length - shown.length} autres jours
        </Button>
      )}
      {open.length > 0 && (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <SeatsField max={max} value={seats} onChange={setWanted} />
            {question && (
              <Field label={question} className="min-w-48 flex-1">
                <Input value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={500} />
              </Field>
            )}
            <Button type="submit" disabled={saving || chosen.length === 0}>
              {chosen.length ? `Je m’inscris à ${plural(chosen.length, 'jour')}` : 'Je m’inscris'}
            </Button>
          </div>
          {waiting.length > 0 && (
            <p className="text-sm text-ink-soft">{waiting.length === chosen.length ? 'Vous serez en liste d’attente.' : `Vous serez en liste d’attente pour ${plural(waiting.length, 'jour')}, avec une place réservée les autres jours.`}</p>
          )}
        </>
      )}
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </form>
  )
}

/** Short enough for a line on a phone. Nothing to say when there is room for everyone. */
const placesLeft = (r: RegistrationSettings) => (r.capacity == null ? '' : wouldWait(r, 1) ? 'Liste d’attente' : plural(r.capacity - r.confirmedSeats, 'place'))

interface RowProps {
  day: CalendarEvent
  /** Only when the days are not all at the same time. */
  time?: string
  registration?: Registration
  open: boolean
  checked: boolean
  onCheck: (on: boolean) => void
}

function DayRow({ day, time, registration, open, checked, onCheck }: RowProps) {
  const cancelRegistration = useAppStore((s) => s.cancelRegistration)
  const date = formatLongDate(day.start)
  const label = (
    <span className="min-w-0">
      <span className="block font-medium whitespace-nowrap">{date}</span>
      {time && <span className="block text-ink-soft">{time}</span>}
    </span>
  )
  const row = 'flex min-h-12 items-center gap-3 px-3 py-2 text-sm'

  if (registration) {
    const waits = registration.status === 'waitlist'
    return (
      <li className={row}>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          {label}
          <Badge tone={waits ? 'amber' : 'green'}>
            {waits ? 'Liste d’attente' : 'Place réservée'}
            {registration.seats > 1 && ` · ${registration.seats} places`}
          </Badge>
          <MyPlaces registrationId={registration.id} />
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="shrink-0 px-2"
          aria-label={`Annuler mon inscription : ${date}`}
          onClick={() => confirm(`Annuler votre inscription à « ${day.title} », ${date} ?`) && cancelRegistration(registration.id)}
        >
          Annuler
        </Button>
      </li>
    )
  }
  return (
    <li>
      <label className={cn(row, open ? 'cursor-pointer' : 'text-ink-soft')}>
        <input type="checkbox" checked={checked} disabled={!open} onChange={(e) => onCheck(e.target.checked)} className="size-4 shrink-0 accent-(--accent)" />
        {label}
        <span className="ml-auto text-right text-ink-soft">{open ? placesLeft(day.registration!) : day.registration ? 'Inscriptions closes' : 'Sans inscription'}</span>
      </label>
    </li>
  )
}
