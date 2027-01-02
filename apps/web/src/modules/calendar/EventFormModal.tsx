import type { CalendarEvent, EventCategory, ResourceBooking } from '@rassemble/shared'
import { DoorOpen, Package } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { ChoiceOptions } from '../../components/ui/ChoiceOptions'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Select, Textarea } from '../../components/ui/Field'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { Modal } from '../../components/ui/Modal'
import { changesSince } from '../../lib/changes'
import { addDays, editedInstant, todayIn, wallClock, zonedInstant } from '../../lib/churchTime'
import { addMinutes, cn, formatPeriod, formatShortDate, formatTime, plural } from '../../lib/format'
import type { RegistrationInput } from '../../lib/api'
import { usePastEvents } from '../../lib/useHistory'
import { useSave } from '../../lib/useSave'
import { useAppStore, type EventInput } from '../../store/useAppStore'
import { availabilityOn, MAX_SERIES_DAYS, otherDaysToCome, toEventInput } from './calendarUtils'

interface Props {
  open: boolean
  onClose: () => void
  /** Day (YYYY-MM-DD) preselected for a new event. */
  defaultDate?: string
  /** Event to edit; omitted to create one. */
  event?: CalendarEvent
}

export function EventFormModal({ open, ...props }: Props) {
  return (
    <Modal open={open} onClose={props.onClose} title={props.event ? 'Modifier l’événement' : 'Nouvel événement'} size="lg">
      <EventEditor {...props} />
    </Modal>
  )
}

/** The slot is one thing: a new time with somebody else's duration is a slot nobody chose. */
const LINKED: (keyof EventInput)[][] = [['start', 'durationMin']]

function EventEditor({ onClose, defaultDate, event }: Omit<Props, 'open'>) {
  /** The event as it was when the form opened: `event` follows what others save meanwhile. */
  const [opened] = useState(() => event && toEventInput(event))
  const addEvent = useAppStore((s) => s.addEvent)
  const updateEvent = useAppStore((s) => s.updateEvent)
  const addSeries = useAppStore((s) => s.addSeries)
  const updateSeries = useAppStore((s) => s.updateSeries)
  return (
    <EventForm
      defaultDate={defaultDate}
      initial={opened}
      event={event}
      submitLabel={event ? 'Enregistrer' : 'Créer l’événement'}
      onClose={onClose}
      repeats
      onSubmit={async (input, id, { dayCount, whole }) => {
        if (event && opened) await (whole ? updateSeries : updateEvent)(event.id, changesSince(opened, input, LINKED))
        else await (dayCount > 1 ? addSeries(input, dayCount, id) : addEvent(input, id))
        onClose()
      }}
    />
  )
}

/** `dayCount`: days to create. `whole`: the change is for every day still to come. */
interface Scope {
  dayCount: number
  whole: boolean
}

interface FormProps {
  defaultDate?: string
  /** Values to start from: the event being edited, or a member's request. */
  initial?: EventInput
  /** Event being edited: its own bookings are not conflicts. */
  event?: CalendarEvent
  /** Offers to create several days at once, or to change the other days too. */
  repeats?: boolean
  submitLabel: string
  /** `id`: of the event to create. If it fails, the message is shown and the form stays open. */
  onSubmit: (input: EventInput, id: string, scope: Scope) => Promise<void>
  onClose: () => void
}

/** The event form, to create, edit, or accept a member's request. */
export function EventForm({ defaultDate, initial, event, repeats = false, submitLabel, onSubmit, onClose }: FormProps) {
  const events = useAppStore((s) => s.events)
  const resources = useAppStore((s) => s.resources)
  const timeZone = useAppStore((s) => s.timeZone)
  const start0 = initial && wallClock(initial.start, timeZone)

  const [title, setTitle] = useState(initial?.title ?? '')
  const [category, setCategory] = useState<EventCategory>(initial?.category ?? 'communaute')
  const [date, setDate] = useState(() => start0?.date ?? defaultDate ?? todayIn(timeZone))
  const [time, setTime] = useState(start0?.time ?? '19:00')
  const [duration, setDuration] = useState(initial?.durationMin ?? 90)
  const [location, setLocation] = useState(initial?.location ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [checkInEnabled, setCheckInEnabled] = useState(initial?.checkInEnabled ?? true)
  const [bookings, setBookings] = useState<ResourceBooking[]>(initial?.bookings ?? [])
  const [registrationOn, setRegistrationOn] = useState(!!initial?.registration)
  const [registration, setRegistration] = useState<RegistrationInput>(() => {
    const r = initial?.registration
    return { capacity: r?.capacity, deadline: r?.deadline, maxPerSignup: r?.maxPerSignup ?? 1, question: r?.question ?? '' }
  })
  const [severalDays, setSeveralDays] = useState(false)
  const [dayCount, setDayCount] = useState(2)
  const [whole, setWhole] = useState(false)
  const { error, setError, saving, save } = useSave()
  const otherDays = repeats && event ? otherDaysToCome(event, events) : []
  const days = repeats && !event && severalDays ? dayCount : 1
  const validDays = Number.isInteger(days) && days >= (severalDays ? 2 : 1) && days <= MAX_SERIES_DAYS
  // A service is planned in Cultes, not written in the agenda.
  const choices = useAppStore((s) => s.eventCategories).filter((c) => c.id !== 'culte' || category === 'culte')

  const startIso = editedInstant(date, time, timeZone, initial?.start) ?? ''
  const slot = { start: startIso, durationMin: Math.max(0, duration) }
  const rooms = resources.filter((r) => r.kind === 'room')
  const equipment = resources.filter((r) => r.kind === 'equipment')
  const booked = (id: string) => bookings.find((b) => b.resourceId === id)?.quantity ?? 0
  const setBooked = (id: string, quantity: number) =>
    setBookings((list) => [...list.filter((b) => b.resourceId !== id), ...(quantity > 0 ? [{ resourceId: id, quantity }] : [])])

  const past = usePastEvents(useAppStore((s) => !!startIso && s.eventsSince !== undefined && date < s.eventsSince))
  // Availability of every resource on the chosen slot, each day, ignoring what is being edited: the other days move too.
  // For those, the API answers: each may have rooms of its own.
  const slots = [slot, ...Array.from({ length: startIso && validDays ? days - 1 : 0 }, (_, n) => ({ ...slot, start: zonedInstant(addDays(date, n + 1), time, timeZone)! }))]
  const edited = event ? [event.id, ...(whole ? otherDays.map((e) => e.id) : [])] : []
  const free = new Map(startIso && past.ready ? resources.map((r) => [r.id, availabilityOn(r, slots, events, edited)]) : [])
  const conflicts = bookings.filter((b) => {
    const a = free.get(b.resourceId)
    return a && b.quantity > a.free
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !startIso) return setError('Le titre, la date et l’heure sont requis.')
    if (!validDays) return setError(`Indiquez de 2 à ${MAX_SERIES_DAYS} jours.`)
    if (conflicts.length) return setError('Certaines salles ou certains matériels ne sont plus disponibles sur ce créneau.')
    if (registrationOn && registration.capacity != null && registration.capacity < 1) return setError('Le nombre de places doit être d’au moins 1.')
    if (registrationOn && registration.deadline && registration.deadline > date) return setError('La date limite d’inscription doit être avant l’événement.')
    const roomNames = rooms.filter((r) => booked(r.id)).map((r) => r.name)
    const input: EventInput = {
      title: title.trim(),
      category,
      start: startIso,
      durationMin: Math.max(0, duration),
      // Without a place typed in, the booked rooms say where it happens.
      location: location.trim() || roomNames.join(', '),
      description: description.trim() || undefined,
      checkInEnabled,
      bookings,
      registration: registrationOn ? { ...registration, question: registration.question.trim() } : undefined,
    }
    void save((id) => onSubmit(input, id, { dayCount: days, whole: whole && otherDays.length > 0 }))
  }

  const busyLabel = (takenBy: CalendarEvent[]) =>
    takenBy.length ? `Pris par « ${takenBy[0].title} » (${days > 1 ? `${formatShortDate(takenBy[0].start)}, ` : ''}${formatTime(takenBy[0].start)}–${formatTime(addMinutes(takenBy[0].start, takenBy[0].durationMin))})` : ''

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      {otherDays.length > 0 && (
        <fieldset className="rounded-2xl border border-line p-4">
          <legend className="px-1 text-sm font-semibold">Cet événement dure plusieurs jours</legend>
          <div className="space-y-2 text-sm">
            {[
              { all: false, label: 'Modifier ce jour seulement' },
              { all: true, label: `Modifier aussi ${otherDays.length > 1 ? `les ${otherDays.length} autres jours` : 'l’autre jour'} à venir` },
            ].map(({ all, label }) => (
              <label key={label} className="flex items-center gap-2">
                <input type="radio" name="scope" checked={whole === all} onChange={() => setWhole(all)} className="size-4 accent-(--accent)" />
                {label}
              </label>
            ))}
            {whole && <p className="text-xs text-ink-soft">Seuls les points que vous changez ici sont repris. Si vous changez la date, les autres jours sont décalés d’autant.</p>}
          </div>
        </fieldset>
      )}
      <Field label="Titre *">
        <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex. Soirée louange" maxLength={120} />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Catégorie">
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            <ChoiceOptions choices={choices} value={category} />
          </Select>
        </Field>
        <Field label="Lieu">
          <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder={rooms.length ? 'Par défaut : les salles réservées' : 'Salle 2'} maxLength={200} />
        </Field>
        <Field label="Date">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Heure">
            <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
          <Field label="Durée (min)">
            <Input type="number" min={0} max={1440} value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
          </Field>
        </div>
      </div>
      {repeats && !event && (
        <div className="space-y-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={severalDays} onChange={(e) => setSeveralDays(e.target.checked)} className="size-4 accent-(--accent)" />
            Sur plusieurs jours de suite
          </label>
          {severalDays && (
            <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
              <Field label="Nombre de jours" className="w-36">
                <Input type="number" min={2} max={MAX_SERIES_DAYS} value={dayCount || ''} onChange={(e) => setDayCount(Number(e.target.value))} />
              </Field>
              <p className="min-w-48 flex-1 pb-2 text-sm text-ink-soft">
                {date && validDays && `${formatPeriod(date, addDays(date, days - 1)).replace(/^d/, 'D')}, à la même heure. `}
                Chaque jour a ses places et ses présences.
              </p>
            </div>
          )}
        </div>
      )}
      <Field label="Description">
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={checkInEnabled} onChange={(e) => setCheckInEnabled(e.target.checked)} className="size-4 accent-(--accent)" />
        Activer le pointage des présences (check-in)
      </label>

      <fieldset className="rounded-2xl border border-line p-4">
        <legend className="px-1 text-sm font-semibold">Salles et matériel</legend>
        {resources.length === 0 ? (
          <p className="text-sm text-ink-soft">
            Aucune salle enregistrée.{' '}
            <Link to="/calendar/resources" onClick={onClose} className="font-semibold text-(--accent) hover:underline">
              Ajouter les salles et le matériel
            </Link>
          </p>
        ) : !past.ready ? (
          <HistoryPending error={past.error} retry={past.retry} />
        ) : (
          <div className="space-y-4">
            {rooms.length > 0 && (
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {rooms.map((r) => {
                  const a = free.get(r.id)
                  const checked = booked(r.id) > 0
                  const taken = !!a && a.free === 0
                  return (
                    <li key={r.id}>
                      <label
                        className={cn(
                          'flex cursor-pointer items-start gap-2 rounded-xl border border-line px-3 py-2 text-sm has-checked:border-(--accent) has-checked:bg-(--accent)/8',
                          taken && !checked && 'cursor-not-allowed opacity-60',
                          taken && checked && 'border-red-300 bg-red-50',
                        )}
                      >
                        <input type="checkbox" checked={checked} disabled={taken && !checked} onChange={(e) => setBooked(r.id, e.target.checked ? 1 : 0)} className="mt-0.5 accent-(--accent)" />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 font-medium">
                            <DoorOpen className="size-3.5 shrink-0 text-ink-soft" /> <span className="min-w-0">{r.name}</span>
                            {r.capacity && <span className="shrink-0 font-normal text-ink-soft">· {r.capacity} pers.</span>}
                          </span>
                          {taken && <span className={cn('block text-xs', checked ? 'text-red-700' : 'text-ink-soft')}>{busyLabel(a.takenBy)}</span>}
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            )}
            {equipment.length > 0 && (
              <ul className="divide-y divide-line rounded-xl border border-line">
                {equipment.map((r) => {
                  const a = free.get(r.id)
                  const qty = booked(r.id)
                  const over = !!a && qty > a.free
                  return (
                    <li key={r.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <Package className="size-4 shrink-0 text-ink-soft" />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{r.name}</p>
                        <p className={cn('text-xs', over ? 'text-red-700' : 'text-ink-soft')}>
                          {a ? `${plural(a.free, 'disponible')} sur ${r.quantity}` : `${r.quantity} en tout`}
                          {a && a.takenBy.length > 0 && ` · aussi pour ${a.takenBy.map((e) => `« ${e.title} »`).join(', ')}`}
                        </p>
                      </div>
                      <Input
                        type="number"
                        aria-label={`Quantité de ${r.name}`}
                        min={0}
                        max={r.quantity}
                        value={qty}
                        onChange={(e) => setBooked(r.id, Math.max(0, Math.min(r.quantity, Number(e.target.value) || 0)))}
                        className={cn('w-20', over && 'border-red-400')}
                      />
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )}
      </fieldset>

      <fieldset className="rounded-2xl border border-line p-4">
        <legend className="px-1 text-sm font-semibold">Inscriptions</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={registrationOn} onChange={(e) => setRegistrationOn(e.target.checked)} className="size-4 accent-(--accent)" />
          Les membres s’inscrivent depuis le portail
        </label>
        {registrationOn && (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Places">
              <Input
                type="number"
                min={1}
                placeholder="Illimité"
                value={registration.capacity ?? ''}
                onChange={(e) => setRegistration((r) => ({ ...r, capacity: e.target.value ? Number(e.target.value) : undefined }))}
              />
            </Field>
            <Field label="Places par inscription">
              <Input
                type="number"
                min={1}
                max={20}
                value={registration.maxPerSignup}
                onChange={(e) => setRegistration((r) => ({ ...r, maxPerSignup: Math.max(1, Math.min(20, Number(e.target.value) || 1)) }))}
              />
            </Field>
            <Field label="Date limite (incluse)">
              <Input type="date" max={date} value={registration.deadline ?? ''} onChange={(e) => setRegistration((r) => ({ ...r, deadline: e.target.value || undefined }))} />
            </Field>
            <Field label="Question posée (facultatif)" className="sm:col-span-3">
              <Input
                value={registration.question}
                maxLength={200}
                placeholder="Ex. Allergies ou régime alimentaire ?"
                onChange={(e) => setRegistration((r) => ({ ...r, question: e.target.value }))}
              />
            </Field>
            <p className="text-xs text-ink-soft sm:col-span-3">
              {days > 1 && 'Ces places sont pour chaque jour. '}Une fois les places prises, les suivants passent en liste d’attente. Ils sont confirmés dans l’ordre d’arrivée quand une place se libère.
              {event?.registration && ` ${plural(event.registration.confirmedSeats, 'place déjà prise', 'places déjà prises')}.`}
            </p>
          </div>
        )}
      </fieldset>

      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}
