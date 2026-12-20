import type { Registration } from '@rassemble/shared'
import { ArrowLeft, CalendarX, Clock, Download, MapPin, Pencil, Ticket, UserCheck, UserPlus, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Avatar } from '../../components/ui/Avatar'
import { Badge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { Field, Input, Select } from '../../components/ui/Field'
import { EmptyState } from '../../components/ui/PageHeader'
import { addMinutes, cn, formatDateYear, formatLongDate, formatShortDate, formatTime, fullName } from '../../lib/format'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { EVENT_CATEGORIES, registrationOpen, seatsLabel } from './calendarUtils'
import { EventFormModal } from './EventFormModal'

/** Admin view of an event's sign-ups: who is coming, who waits, add or remove people, export. */
export function EventRegistrationsPage() {
  const { eventId } = useParams()
  const event = useAppStore((s) => s.events.find((e) => e.id === eventId))
  const all = useAppStore((s) => s.registrations)
  const checkIns = useAppStore((s) => s.checkIns)
  const peopleById = usePeopleById()
  const [editing, setEditing] = useState(false)

  if (!event) {
    return (
      <Card className="mt-6">
        <EmptyState icon={<CalendarX className="size-6" />} title="Événement introuvable">
          <Link to="/calendar" className="font-semibold text-(--accent) hover:underline">
            Retour à l’agenda
          </Link>
        </EmptyState>
      </Card>
    )
  }

  const registrations = all.filter((r) => r.eventId === event.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const confirmed = registrations.filter((r) => r.status === 'confirmed')
  const waiting = registrations.filter((r) => r.status === 'waitlist')
  const present = new Set(checkIns.filter((c) => c.eventId === event.id).map((c) => c.personId))
  const settings = event.registration
  const cat = EVENT_CATEGORIES[event.category]

  const exportCsv = () => {
    const cells = (values: (string | number)[]) => values.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(';')
    const rows = registrations.map((r) => {
      const p = peopleById.get(r.personId)
      return cells([
        p?.lastName ?? '',
        p?.firstName ?? '',
        p?.email ?? '',
        p?.phone ?? '',
        r.seats,
        r.status === 'confirmed' ? 'Confirmé' : 'Liste d’attente',
        r.answer,
        new Date(r.createdAt).toLocaleString('fr-FR'),
      ])
    })
    const header = cells(['Nom', 'Prénom', 'E-mail', 'Téléphone', 'Places', 'Statut', settings?.question || 'Réponse', 'Inscrit le'])
    // BOM so that Excel reads the accents correctly.
    const blob = new Blob(['\uFEFF' + [header, ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `inscriptions-${event.title.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}-${event.start.slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <>
      <Link to="/calendar" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" /> Agenda
      </Link>

      <Card className="mb-6 p-5">
        <div className="flex flex-wrap items-start gap-4">
          <div className="min-w-0 flex-1">
            <span className={cn('rounded-full border px-2 py-0.5 text-xs font-semibold', cat.chip)}>{cat.label}</span>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">{event.title}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="size-4" /> {formatLongDate(event.start)} · {formatTime(event.start)} – {formatTime(addMinutes(event.start, event.durationMin))}
              </span>
              {event.location && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="size-4" /> {event.location}
                </span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {registrations.length > 0 && (
              <Button variant="secondary" onClick={exportCsv}>
                <Download className="size-4" /> Exporter (CSV)
              </Button>
            )}
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil className="size-4" /> Modifier
            </Button>
            {event.checkInEnabled && (
              <Link to={`/calendar/check-in?event=${event.id}`}>
                <Button>
                  <UserCheck className="size-4" /> Pointage
                </Button>
              </Link>
            )}
          </div>
        </div>

        {settings && (
          <dl className="mt-5 grid gap-3 sm:grid-cols-4">
            <Stat label="Places prises" value={settings.capacity != null ? `${settings.confirmedSeats} / ${settings.capacity}` : String(settings.confirmedSeats)} />
            <Stat label="En liste d’attente" value={`${waiting.length}`} tone={waiting.length ? 'amber' : undefined} />
            <Stat label="Inscriptions" value={`${registrations.length}`} />
            <Stat
              label="Date limite"
              value={settings.deadline ? formatShortDate(settings.deadline + 'T12:00:00') : 'Jusqu’au début'}
              hint={registrationOpen(event) ? 'Inscriptions ouvertes' : 'Inscriptions closes'}
            />
          </dl>
        )}
      </Card>

      {!settings ? (
        <Card>
          <EmptyState icon={<Ticket className="size-6" />} title="Les inscriptions ne sont pas ouvertes">
            <p>Ouvrez-les pour que les membres s’inscrivent depuis le portail (avec un nombre de places, une date limite et une question si besoin).</p>
            <Button className="mt-4" onClick={() => setEditing(true)}>
              Ouvrir les inscriptions
            </Button>
          </EmptyState>
        </Card>
      ) : (
        <div className="grid gap-6 xl:grid-cols-3">
          <div className="space-y-6 xl:col-span-2">
            <RegistrationTable title="Confirmés" subtitle={seatsLabel(settings)} rows={confirmed} question={settings.question} present={present} empty="Personne n’est encore inscrit." />
            {waiting.length > 0 && (
              <RegistrationTable
                title="Liste d’attente"
                subtitle="Confirmés automatiquement, dans cet ordre, quand des places se libèrent."
                rows={waiting}
                question={settings.question}
                present={present}
                ranked
              />
            )}
          </div>
          <AddRegistration eventId={event.id} maxPerSignup={settings.maxPerSignup} question={settings.question} taken={new Set(registrations.map((r) => r.personId))} />
        </div>
      )}

      <EventFormModal open={editing} onClose={() => setEditing(false)} event={event} />
    </>
  )
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'amber' }) {
  return (
    <div className="rounded-xl bg-slate-50 px-4 py-3">
      <dt className="text-xs text-ink-soft">{label}</dt>
      <dd className={cn('text-xl font-bold', tone === 'amber' && 'text-amber-600')}>{value}</dd>
      {hint && <dd className="text-xs text-ink-soft">{hint}</dd>}
    </div>
  )
}

function RegistrationTable(props: { title: string; subtitle: string; rows: Registration[]; question: string; present: Set<string>; ranked?: boolean; empty?: string }) {
  const { title, subtitle, rows, question, present, ranked, empty } = props
  const peopleById = usePeopleById()
  const cancelRegistration = useAppStore((s) => s.cancelRegistration)

  return (
    <Card>
      <CardHeader title={title} subtitle={subtitle} />
      {rows.length === 0 ? (
        <p className="px-5 py-6 text-center text-sm text-ink-soft">{empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-line text-left text-xs tracking-wide text-ink-soft uppercase">
              <tr>
                {ranked && <th className="w-10 py-2.5 pl-5 font-semibold">N°</th>}
                <th className={cn('py-2.5 font-semibold', !ranked && 'pl-5')}>Personne</th>
                <th className="px-3 py-2.5 text-right font-semibold">Places</th>
                {question && <th className="px-3 py-2.5 font-semibold">{question}</th>}
                <th className="hidden px-3 py-2.5 font-semibold md:table-cell">Inscrit le</th>
                <th className="w-12 pr-5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r, i) => {
                const person = peopleById.get(r.personId)
                return (
                  <tr key={r.id}>
                    {ranked && <td className="py-2.5 pl-5 text-ink-soft tabular-nums">{i + 1}</td>}
                    <td className={cn('py-2.5', !ranked && 'pl-5')}>
                      {person ? (
                        <Link to={`/people/${person.id}`} className="flex items-center gap-2.5 font-medium hover:underline">
                          <Avatar person={person} size="sm" /> {fullName(person)}
                          {present.has(person.id) && <Badge tone="green">Présent</Badge>}
                        </Link>
                      ) : (
                        <span className="text-ink-soft">Personne supprimée</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{r.seats}</td>
                    {question && <td className="max-w-56 truncate px-3 py-2.5 text-ink-soft" title={r.answer}>{r.answer || '—'}</td>}
                    <td className="hidden px-3 py-2.5 text-ink-soft md:table-cell">{formatDateYear(r.createdAt)}</td>
                    <td className="pr-5 text-right">
                      <IconButton
                        aria-label={`Annuler l’inscription de ${person ? fullName(person) : 'cette personne'}`}
                        className="hover:text-red-600"
                        onClick={() => confirm(`Annuler l’inscription de ${person ? fullName(person) : 'cette personne'} ?`) && cancelRegistration(r.id)}
                      >
                        <X className="size-4" />
                      </IconButton>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

/** Admins sign someone up (e.g. by phone), even after the deadline. */
function AddRegistration({ eventId, maxPerSignup, question, taken }: { eventId: string; maxPerSignup: number; question: string; taken: Set<string> }) {
  const people = useAppStore((s) => s.people)
  const register = useAppStore((s) => s.register)
  const [personId, setPersonId] = useState('')
  const [seats, setSeats] = useState(1)
  const [answer, setAnswer] = useState('')
  const candidates = people.filter((p) => p.status !== 'inactif' && !taken.has(p.id)).sort((a, b) => a.lastName.localeCompare(b.lastName, 'fr'))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!personId) return
    register(eventId, { personId, seats, answer: answer.trim() })
    setPersonId('')
    setSeats(1)
    setAnswer('')
  }

  return (
    <Card className="h-fit">
      <CardHeader title="Inscrire quelqu’un" subtitle="Par exemple une inscription reçue par téléphone." />
      <form onSubmit={submit} className="space-y-4 px-5 py-4">
        <Field label="Personne">
          <Select value={personId} onChange={(e) => setPersonId(e.target.value)}>
            <option value="">— Choisir —</option>
            {candidates.map((p) => (
              <option key={p.id} value={p.id}>
                {fullName(p)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={`Places (max. ${maxPerSignup} pour les membres)`}>
          <Input type="number" min={1} max={100} value={seats} onChange={(e) => setSeats(Math.max(1, Number(e.target.value) || 1))} />
        </Field>
        {question && (
          <Field label={question}>
            <Input value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={500} />
          </Field>
        )}
        <Button type="submit" disabled={!personId} className="w-full">
          <UserPlus className="size-4" /> Inscrire
        </Button>
      </form>
    </Card>
  )
}
