import type { CalendarEvent, Registration } from '@rassemble/shared'
import { CalendarDays, Clock, MapPin, Ticket } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Field, Input, Select } from '../components/ui/Field'
import { addMinutes, formatLongDate, formatShortDate, formatTime } from '../lib/format'
import { EVENT_CATEGORIES, registrationOpen, seatsLabel } from '../modules/calendar/calendarUtils'
import { useAppStore } from '../store/useAppStore'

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
          {open.length === 0 && <Card className="px-4 py-6 text-center text-sm text-ink-soft">Aucun événement ne prend d’inscriptions pour l’instant.</Card>}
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
    </div>
  )
}

function EventCard({ event, children }: { event: CalendarEvent; children: ReactNode }) {
  return (
    <Card className="p-4">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-(--accent)/10 text-(--accent)">
          <CalendarDays className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">{event.title}</h3>
          <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-ink-soft">
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3.5" /> {formatLongDate(event.start)}, {formatTime(event.start)}–{formatTime(addMinutes(event.start, event.durationMin))}
            </span>
            {event.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5" /> {event.location}
              </span>
            )}
          </p>
          {event.description && <p className="mt-2 text-sm">{event.description}</p>}
        </div>
      </div>
      <div className="mt-4 border-t border-line pt-3">{children}</div>
    </Card>
  )
}

function MyRegistration({ event, registration }: { event: CalendarEvent; registration: Registration }) {
  const cancelRegistration = useAppStore((s) => s.cancelRegistration)
  const waiting = registration.status === 'waitlist'
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <Badge tone={waiting ? 'amber' : 'green'}>{waiting ? 'Liste d’attente' : 'Inscription confirmée'}</Badge>
      <span className="text-ink-soft">
        {registration.seats} place{registration.seats > 1 ? 's' : ''}
        {registration.answer && ` · ${registration.answer}`}
      </span>
      {waiting && <span className="w-full text-xs text-ink-soft">Votre inscription sera confirmée automatiquement si une place se libère.</span>}
      <Button
        variant="secondary"
        size="sm"
        className="ml-auto"
        onClick={() => confirm(`Annuler votre inscription à « ${event.title} » ?`) && cancelRegistration(registration.id)}
      >
        Annuler mon inscription
      </Button>
    </div>
  )
}

function SignUpForm({ event }: { event: CalendarEvent }) {
  const register = useAppStore((s) => s.register)
  const settings = event.registration!
  const [seats, setSeats] = useState(1)
  const [answer, setAnswer] = useState('')
  const full = settings.capacity != null && (settings.waitlistSeats > 0 || settings.confirmedSeats + seats > settings.capacity)

  if (!registrationOpen(event)) {
    return <p className="text-sm text-ink-soft">Les inscriptions sont closes.</p>
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    register(event.id, { seats, answer: answer.trim() })
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <Ticket className="size-4 text-(--accent)" />
        <span className="font-medium">{seatsLabel(settings)}</span>
        {settings.deadline && <span className="text-ink-soft">· jusqu’au {formatShortDate(settings.deadline + 'T12:00:00')}</span>}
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
        <Button type="submit" variant={full ? 'secondary' : 'primary'}>
          {full ? 'Rejoindre la liste d’attente' : 'Je m’inscris'}
        </Button>
      </div>
    </form>
  )
}
