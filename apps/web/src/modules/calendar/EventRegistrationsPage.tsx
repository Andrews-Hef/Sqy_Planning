import { ReferenceLink } from '../../app/ReferenceLink'
import { useAccess } from '../../app/useAccess'
import type { Registration } from '@rassemble/shared'
import { CalendarX, Clock, Download, MapPin, Pencil, Ticket, UserCheck, UserPlus, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ChoiceBadge } from '../../components/ui/ChoiceBadge'
import { Avatar } from '../../components/ui/Avatar'
import { BackLink } from '../../components/ui/BackLink'
import { Badge } from '../../components/ui/Badge'
import { Button, ButtonLink, IconButton } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Select } from '../../components/ui/Field'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { EmptyState } from '../../components/ui/PageHeader'
import { dayFormatter } from '../../lib/churchTime'
import { downloadCsv } from '../../lib/download'
import { byLastName, cn, formatDateYear, formatLongDate, formatShortDate, formatTimes, fullName, plural } from '../../lib/format'
import { useHistory } from '../../lib/useHistory'
import { useSave } from '../../lib/useSave'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { AllocationsSection } from './AllocationsSection'
import { registrationOpen, seatsLabel } from './calendarUtils'
import { EventFormModal } from './EventFormModal'
import { registrationsCsv } from './registrationsCsv'

/** Admin view of an event's sign-ups: who is coming, who waits, add or remove people, export. */
export function EventRegistrationsPage() {
  const { can } = useAccess()
  const { eventId } = useParams()
  const event = useAppStore((s) => s.events.find((e) => e.id === eventId))
  const events = useAppStore((s) => s.events)
  const navigate = useNavigate()
  const all = useAppStore((s) => s.registrations)
  const allocations = useAppStore((s) => s.allocations)
  const checkIns = useAppStore((s) => s.checkIns)
  const timeZone = useAppStore((s) => s.timeZone)
  const peopleById = usePeopleById()
  // It brings the event itself when it is an old one.
  const history = useHistory(eventId ? `events/${eventId}` : undefined)
  const [editing, setEditing] = useState(false)

  if (!event && !history.ready) {
    return (
      <>
        <BackLink to="/calendar">Agenda</BackLink>
        <Card>
          <HistoryPending error={history.error} retry={history.retry} />
        </Card>
      </>
    )
  }

  if (!event) {
    return (
      <Card className="mt-6">
        <EmptyState icon={<CalendarX className="size-6" />} title="Événement introuvable" page>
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
  const days = event.seriesId ? events.filter((e) => e.seriesId === event.seriesId) : []

  const exportCsv = () => {
    const name = event.title.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()
    downloadCsv(registrationsCsv(registrations, peopleById, settings?.question, allocations.filter((a) => a.eventId === event.id)), `inscriptions-${name}-${dayFormatter(timeZone)(event.start)}.csv`)
  }

  return (
    <>
      <BackLink to="/calendar">Agenda</BackLink>

      <Card className="mb-6 p-5">
        <div className="flex flex-wrap items-start gap-4">
          <div className="min-w-0 flex-1 basis-60">
            <ChoiceBadge list="eventCategories" id={event.category} />
            <h1 className="mt-2 text-3xl font-bold tracking-tight">{event.title}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="size-4" /> {formatLongDate(event.start)} · {formatTimes(event.start, event.durationMin)}
              </span>
              {event.location && (
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <MapPin className="size-4 shrink-0" /> <span className="min-w-0">{event.location}</span>
                </span>
              )}
            </p>
            {days.length > 1 && (
              <Field label="Jour" className="mt-3 max-w-60">
                <Select value={event.id} onChange={(e) => navigate(`/calendar/events/${e.target.value}`, { replace: true })}>
                  {days.map((d) => (
                    <option key={d.id} value={d.id}>
                      {formatShortDate(d.start)}
                      {d.registration && `, ${plural(d.registration.confirmedSeats, 'inscrit')}`}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {can('events') && history.ready && registrations.length > 0 && (
              <Button variant="secondary" onClick={exportCsv}>
                <Download className="size-4" /> Exporter (CSV)
              </Button>
            )}
            {can('events') && <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil className="size-4" /> Modifier
            </Button>}
            {can('attendance') && event.checkInEnabled && (
              <ButtonLink to={`/calendar/check-in?event=${event.id}`}>
                <UserCheck className="size-4" /> Pointage
              </ButtonLink>
            )}
          </div>
        </div>

        {settings && (
          <dl className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-4">
            <Stat label="Places prises" value={settings.capacity != null ? `${settings.confirmedSeats} / ${settings.capacity}` : String(settings.confirmedSeats)} />
            <Stat label="En liste d’attente" value={history.ready ? `${waiting.length}` : '…'} tone={history.ready && waiting.length ? 'amber' : undefined} />
            <Stat label="Inscriptions" value={history.ready ? `${registrations.length}` : '…'} />
            <Stat
              label="Date limite"
              value={settings.deadline ? formatShortDate(settings.deadline) : 'Jusqu’au début'}
              hint={registrationOpen(event, timeZone) ? 'Inscriptions ouvertes' : 'Inscriptions closes'}
            />
          </dl>
        )}
      </Card>

      {!settings ? (
        <Card>
          <EmptyState icon={<Ticket className="size-6" />} title="Les inscriptions ne sont pas ouvertes">
            {can('events') && <><p>Ouvrez-les pour que les membres s’inscrivent depuis le portail (avec un nombre de places, une date limite et une question si besoin).</p>
            <Button className="mt-4" onClick={() => setEditing(true)}>
              Ouvrir les inscriptions
            </Button></>}
          </EmptyState>
        </Card>
      ) : !history.ready ? (
        <Card>
          <HistoryPending error={history.error} retry={history.retry} />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <div className="min-w-0 space-y-6 xl:col-span-2">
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
          {can('events') && <AddRegistration eventId={event.id} maxPerSignup={settings.maxPerSignup} question={settings.question} taken={new Set(registrations.map((r) => r.personId))} />}
        </div>
      )}

      {settings && history.ready && <AllocationsSection eventId={event.id} confirmed={confirmed} />}

      <EventFormModal open={editing} onClose={() => setEditing(false)} event={event} />
    </>
  )
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'amber' }) {
  return (
    <div className="rounded-2xl bg-(--accent)/5 px-4 py-3">
      <dt className="text-xs text-ink-soft">{label}</dt>
      <dd className={cn('text-xl font-bold', tone === 'amber' && 'text-amber-600')}>{value}</dd>
      {hint && <dd className="text-xs text-ink-soft">{hint}</dd>}
    </div>
  )
}

function RegistrationTable(props: { title: string; subtitle: string; rows: Registration[]; question: string; present: Set<string>; ranked?: boolean; empty?: string }) {
  const { can } = useAccess()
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
            <thead className="border-b border-line text-left text-xs text-ink-soft">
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
                        <ReferenceLink permission="people" to={`/people/${person.id}`} className="flex items-center gap-2.5 font-medium hover:underline">
                          <Avatar person={person} size="sm" /> {fullName(person)}
                          {present.has(person.id) && <Badge tone="green">Présent</Badge>}
                        </ReferenceLink>
                      ) : (
                        <span className="text-ink-soft">Personne supprimée</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{r.seats}</td>
                    {question && <td className="max-w-80 min-w-40 px-3 py-2.5 text-ink-soft wrap-anywhere">{r.answer || '—'}</td>}
                    <td className="hidden px-3 py-2.5 text-ink-soft md:table-cell">{formatDateYear(r.createdAt)}</td>
                    <td className="pr-5 text-right">
                      {can('events') && <IconButton
                        aria-label={`Annuler l’inscription de ${person ? fullName(person) : 'cette personne'}`}
                        className="hover:text-red-600"
                        onClick={() => confirm(`Annuler l’inscription de ${person ? fullName(person) : 'cette personne'} ?`) && cancelRegistration(r.id)}
                      >
                        <X className="size-4" />
                      </IconButton>}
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
  const [seats, setSeats] = useState('1')
  const [answer, setAnswer] = useState('')
  const { error, saving, save } = useSave()
  const candidates = people.filter((p) => p.status !== 'inactif' && !taken.has(p.id)).sort(byLastName)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!personId) return
    if (!(await save((id) => register(eventId, { personId, seats: Number(seats), answer: answer.trim() }, id)))) return
    setPersonId('')
    setSeats('1')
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
          <Input type="number" min={1} max={100} value={seats} required onChange={(e) => setSeats(e.target.value)} />
        </Field>
        {question && (
          <Field label={question}>
            <Input value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={500} />
          </Field>
        )}
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <Button type="submit" disabled={!personId || saving} className="w-full">
          <UserPlus className="size-4" /> Inscrire
        </Button>
      </form>
    </Card>
  )
}
