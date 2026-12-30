import type { CalendarEvent, Registration } from '@rassemble/shared'
import { Ticket } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card, EmptyCard } from '../components/ui/Card'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { Field, Input, Select } from '../components/ui/Field'
import { formatShortDate, formatTime, plural } from '../lib/format'
import { EVENT_CATEGORIES, registrationOpen, seatsLabel } from '../modules/calendar/calendarUtils'
import { EventCard } from '../modules/calendar/EventCard'
import { useSave } from '../lib/useSave'
import { useAppStore } from '../store/useAppStore'
import { MyEventRequests } from './MyEventRequests'

/** Member view: events to sign up for, my sign-ups, and what is coming up. */
export function PortalEvents() {
  const events = useAppStore((s) => s.events)
  const registrations = useAppStore((s) => s.registrations)
  const me = useAppStore((s) => s.currentUserId)
  const [now] = useState(() => Date.now())

  const upcoming = events.filter((e) => new Date(e.start).getTime() + e.durationMin * 60_000 > now)
  const mine = new Map(registrations.filter((r) => r.personId === me).map((r) => [r.eventId, r]))
  const signedUp = upcoming.filter((e) => mine.has(e.id))
  const open = upcoming.filter((e) => e.registration && !mine.has(e.id))
  const others = upcoming.filter((e) => !e.registration).slice(0, 8)

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Événements</h1>
        <p className="mt-1 text-ink-soft">Inscrivez-vous aux rencontres, repas et sorties de l’église.</p>
      </div>

      {signedUp.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold">Mes inscriptions</h2>
          <div className="space-y-3">
            {signedUp.map((e) => (
              <EventCard key={e.id} event={e}>
                <MyRegistration event={e} registration={mine.get(e.id)!} />
              </EventCard>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-3 font-semibold">Inscriptions ouvertes</h2>
        <div className="space-y-3">
          {open.map((e) => (
            <EventCard key={e.id} event={e}>
              <SignUpForm event={e} />
            </EventCard>
          ))}
          {open.length === 0 && <EmptyCard>Aucun événement ne prend d’inscriptions pour l’instant.</EmptyCard>}
        </div>
      </section>

      {others.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold">À venir</h2>
          <Card>
            <ul className="divide-y divide-line">
              {others.map((e) => (
                <li key={e.id} className="flex items-center gap-3 px-4 py-3">
                  <span className={`size-2.5 shrink-0 rounded-full ${EVENT_CATEGORIES[e.category].dot}`} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{e.title}</p>
                    <p className="text-sm text-ink-soft">
                      {formatShortDate(e.start)} · {formatTime(e.start)}
                      {e.location && ` · ${e.location}`}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      <MyEventRequests />
    </div>
  )
}

function MyRegistration({ event, registration }: { event: CalendarEvent; registration: Registration }) {
  const cancelRegistration = useAppStore((s) => s.cancelRegistration)
  const waiting = registration.status === 'waitlist'
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <Badge tone={waiting ? 'amber' : 'green'}>{waiting ? 'Liste d’attente' : 'Inscription confirmée'}</Badge>
      <span className="min-w-0 text-ink-soft">
        {plural(registration.seats, 'place')}
        {registration.answer && ` · ${registration.answer}`}
      </span>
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

function SignUpForm({ event }: { event: CalendarEvent }) {
  const register = useAppStore((s) => s.register)
  const timeZone = useAppStore((s) => s.timeZone)
  const settings = event.registration!
  const [seats, setSeats] = useState(1)
  const [answer, setAnswer] = useState('')
  const { error, saving, save } = useSave()
  const full = settings.capacity != null && (settings.waitlistSeats > 0 || settings.confirmedSeats + seats > settings.capacity)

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
        {settings.maxPerSignup > 1 && (
          <Field label="Nombre de personnes" className="w-44">
            <Select value={seats} onChange={(e) => setSeats(Number(e.target.value))}>
              {Array.from({ length: settings.maxPerSignup }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? '1 (moi seul)' : `${n} (moi + ${n - 1})`}
                </option>
              ))}
            </Select>
          </Field>
        )}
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
