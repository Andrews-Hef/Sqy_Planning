import { useAccess } from '../../app/useAccess'
import type { CalendarEvent } from '@rassemble/shared'
import { CalendarPlus, CalendarRange, ChevronLeft, ChevronRight, Clock, DoorOpen, ExternalLink, FileUp, MapPin, Megaphone, Pencil, Ticket, Trash2, UserCheck } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { SabbathCard } from '../../components/SabbathCard'
import { ChoiceBadge } from '../../components/ui/ChoiceBadge'
import { Button, ButtonLink, IconButton } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { Modal } from '../../components/ui/Modal'
import { PageHeader } from '../../components/ui/PageHeader'
import { addMonths, todayIn } from '../../lib/churchTime'
import { CHOICE_COLORS, useChoices } from '../../lib/choices'
import { cn, formatLongDate, formatMonth, formatShortDate, formatTime, formatTimes, isUpcoming, plural } from '../../lib/format'
import { bothHistories, useHistory, usePastEvents, usePastPlans } from '../../lib/useHistory'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { AnnounceEventModal } from '../announcements/AnnounceEventModal'
import { CalendarTabs } from './CalendarTabs'
import { entriesByDay, firstOfSeries, monthGrid, otherDaysToCome, seatsLabel, useCalendarEntries, type CalendarEntry } from './calendarUtils'
import { EventFormModal } from './EventFormModal'
import { ImportEventsModal } from './ImportEventsModal'
import { deletionNotice, registrationsNotice } from './headcountUtils'

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']

export function CalendarPage() {
  const { can } = useAccess()
  const entries = useCalendarEntries()
  const timeZone = useAppStore((s) => s.timeZone)
  const plansSince = useAppStore((s) => s.plansSince)
  const eventsSince = useAppStore((s) => s.eventsSince)
  const today = todayIn(timeZone)
  /** Any day of the month shown. */
  const [month, setMonth] = useState(today)
  const [selectedDay, setSelectedDay] = useState(today)
  const [creating, setCreating] = useState(false)
  const [importing, setImporting] = useState(false)
  const [opened, setOpened] = useState<CalendarEntry | null>(null)
  const [editing, setEditing] = useState<CalendarEvent | null>(null)
  const [announcing, setAnnouncing] = useState<CalendarEvent | null>(null)

  const categories = useAppStore((s) => s.eventCategories)
  const category = useChoices('eventCategories')
  const days = useMemo(() => monthGrid(month), [month])
  const byDay = useMemo(() => entriesByDay(entries, timeZone), [entries, timeZone])

  const showsBefore = (since: string | undefined) => since === undefined || days[0] < since || selectedDay < since
  const past = bothHistories(usePastPlans(showsBefore(plansSince)), usePastEvents(showsBefore(eventsSince)))
  const shiftMonth = (delta: number) => setMonth((m) => addMonths(m, delta))
  const upcoming = firstOfSeries(entries.filter((e) => isUpcoming(e.start))).slice(0, 6)
  const selectedEntries = byDay.get(selectedDay) ?? []

  return (
    <>
      <PageHeader
        title="Agenda & présences"
        subtitle="Événements à venir et pointage des arrivées"
        actions={can('events') && (
          <>
            <Button variant="secondary" onClick={() => setImporting(true)}>
              <FileUp className="size-4" /> Importer
            </Button>
            <Button onClick={() => setCreating(true)}>
              <CalendarPlus className="size-4" /> Nouvel événement
            </Button>
          </>
        )}
      />
      <CalendarTabs />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <div className="flex items-center gap-2 border-b border-line px-5 py-3">
            <h2 className="flex-1 text-lg font-semibold capitalize">{formatMonth(month.slice(0, 7))}</h2>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setMonth(today)
                setSelectedDay(today)
              }}
            >
              Aujourd’hui
            </Button>
            <IconButton aria-label="Mois précédent" onClick={() => shiftMonth(-1)}>
              <ChevronLeft className="size-4" />
            </IconButton>
            <IconButton aria-label="Mois suivant" onClick={() => shiftMonth(1)}>
              <ChevronRight className="size-4" />
            </IconButton>
          </div>

          {!past.ready && <HistoryPending error={past.error} retry={past.retry} />}
          <div hidden={!past.ready} className="grid grid-cols-7 border-b border-line text-center text-xs font-semibold text-ink-soft">
            {WEEKDAYS.map((d) => (
              <div key={d} className="py-2">
                {d}
              </div>
            ))}
          </div>
          <div hidden={!past.ready} className="grid grid-cols-7">
            {days.map((d, i) => {
              const inMonth = d.slice(0, 7) === month.slice(0, 7)
              const isToday = d === today
              const isSelected = d === selectedDay
              const list = byDay.get(d) ?? []
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSelectedDay(d)}
                  aria-label={`${formatLongDate(d)}, ${plural(list.length, 'événement')}`}
                  aria-pressed={isSelected}
                  className={cn(
                    'flex min-h-24 flex-col items-stretch gap-1 border-r border-b border-line p-0.5 text-left transition hover:bg-(--accent)/5 sm:p-1.5',
                    i % 7 === 6 && 'border-r-0',
                    i >= 35 && 'border-b-0',
                    !inMonth && 'bg-(--accent)/5 text-ink-soft',
                    isSelected && 'bg-(--accent)/5 ring-2 ring-(--accent) ring-inset',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-6 items-center justify-center self-end rounded-full text-xs font-semibold',
                      isToday && 'accent-fill text-white',
                    )}
                  >
                    {Number(d.slice(8))}
                  </span>
                  {list.slice(0, 2).map((e) => (
                    <span key={e.id} className={cn('truncate rounded border py-0.5 text-center text-[11px] font-medium sm:px-1 sm:text-left', category(e.category).chip)}>
                      {formatTime(e.start)}
                      {/* No room on a phone: the day's list is below. */}
                      <span className="hidden sm:inline"> {e.title}</span>
                    </span>
                  ))}
                  {list.length > 2 && <span className="text-center text-[11px] text-ink-soft sm:px-1 sm:text-left">+{plural(list.length - 2, 'autre')}</span>}
                </button>
              )
            })}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-5 py-3 text-xs text-ink-soft">
            {categories.map((c) => (
              <span key={c.id} className="inline-flex items-center gap-1.5">
                <span className={cn('size-2 shrink-0 rounded-full', CHOICE_COLORS[c.color].dot)} /> {c.name}
              </span>
            ))}
          </div>
        </Card>

        <div className="space-y-6">
          <SabbathCard />
          {past.ready && (
            <Card>
              <CardHeader title={formatLongDate(selectedDay)} subtitle={plural(selectedEntries.length, 'événement')} />
              <EntryList entries={selectedEntries} onOpen={setOpened} empty="Rien de prévu ce jour-là." />
            </Card>
          )}
          <Card>
            <CardHeader title="Prochains événements" />
            <EntryList entries={upcoming} onOpen={setOpened} showDate empty="Aucun événement à venir." />
          </Card>
        </div>
      </div>

      <EventFormModal open={creating} onClose={() => setCreating(false)} defaultDate={selectedDay} />
      <ImportEventsModal open={importing} onClose={() => setImporting(false)} />
      <EntryModal
        key={opened?.id}
        entry={opened}
        onClose={() => setOpened(null)}
        onEdit={(event) => {
          setOpened(null)
          setEditing(event)
        }}
        onAnnounce={(event) => {
          setOpened(null)
          setAnnouncing(event)
        }}
      />
      {announcing && <AnnounceEventModal event={announcing} onClose={() => setAnnouncing(null)} />}
      <EventFormModal open={editing !== null} onClose={() => setEditing(null)} event={editing ?? undefined} />
    </>
  )
}

function EntryList({ entries, onOpen, showDate, empty }: { entries: CalendarEntry[]; onOpen: (e: CalendarEntry) => void; showDate?: boolean; empty: string }) {
  const category = useChoices('eventCategories')
  if (entries.length === 0) return <p className="px-5 py-6 text-center text-sm text-ink-soft">{empty}</p>
  return (
    <ul className="divide-y divide-line">
      {entries.map((e) => (
        <li key={e.id}>
          <button type="button" onClick={() => onOpen(e)} className="flex w-full items-start gap-3 px-5 py-3 text-left transition hover:bg-(--accent)/5">
            <span className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', category(e.category).dot)} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{e.title}</div>
              <div className="text-sm text-ink-soft">
                {showDate && `${formatShortDate(e.start)} · `}
                {formatTimes(e.start, e.durationMin)}
                {e.location && ` · ${e.location}`}
              </div>
            </div>
          </button>
        </li>
      ))}
    </ul>
  )
}

function EntryModal({ entry, onClose, onEdit, onAnnounce }: { entry: CalendarEntry | null; onClose: () => void; onEdit: (event: CalendarEvent) => void; onAnnounce: (event: CalendarEvent) => void }) {
  const { can } = useAccess()
  const removeEvent = useAppStore((s) => s.removeEvent)
  const removeSeries = useAppStore((s) => s.removeSeries)
  const events = useAppStore((s) => s.events)
  /** Asking which days to remove. */
  const [choosing, setChoosing] = useState(false)
  const attendance = useAppStore((s) => (entry ? s.checkIns.filter((c) => c.eventId === entry.id).length : 0))
  const history = useHistory(can('attendance') && entry?.checkInEnabled ? `events/${entry.id}` : undefined)
  const event = useAppStore((s) => (entry?.kind === 'event' ? s.events.find((e) => e.id === entry.id) : undefined))
  const resources = useAppStore((s) => s.resources)
  const headcounts = useAppStore((s) => s.headcounts)
  const announcements = useAppStore((s) => s.announcements)
  const { error, saving, save } = useSave()
  if (!entry) return null
  const otherDays = event ? otherDaysToCome(event, events) : []
  // One announcement is enough for all the days.
  const days = new Set(events.filter((e) => e.id === event?.id || (event?.seriesId && e.seriesId === event.seriesId)).map((e) => e.id))
  const announced = event && announcements.filter((a) => a.eventId && days.has(a.eventId))
  const booked = (event?.bookings ?? [])
    .map((b) => {
      const r = resources.find((x) => x.id === b.resourceId)
      return r ? (r.kind === 'equipment' ? `${r.name} × ${b.quantity}` : r.name) : null
    })
    .filter(Boolean)
  const remove = async () => {
    if (!confirm(`Supprimer « ${entry.title} » ?${registrationsNotice(event?.registration)}${announcements.some((a) => a.eventId === entry.id) ? ' Son annonce sera supprimée aussi.' : ''}${deletionNotice(headcounts, entry.id)}`)) return
    if (await save(() => removeEvent(entry.id))) onClose()
  }
  const removeAll = async () => {
    const all = event ? [event, ...otherDays] : []
    const seats = { confirmedSeats: 0, waitlistSeats: 0 }
    for (const { registration: r } of all) {
      seats.confirmedSeats += r?.confirmedSeats ?? 0
      seats.waitlistSeats += r?.waitlistSeats ?? 0
    }
    const gone = new Set(all.map((e) => e.id))
    if (!confirm(`Supprimer ${all.length} jours de « ${entry.title} » ?${registrationsNotice(seats)}${announcements.some((a) => a.eventId && gone.has(a.eventId)) ? ' Son annonce sera supprimée aussi.' : ''}${deletionNotice(headcounts, entry.id)}`)) return
    if (await save(() => removeSeries(entry.id))) onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={entry.title}
      footer={
        <>
          {can('events') && entry.kind === 'event' && (
            <Button variant="danger" className="mr-auto" disabled={saving} aria-expanded={otherDays.length ? choosing : undefined} onClick={otherDays.length ? () => setChoosing(!choosing) : remove}>
              <Trash2 className="size-4" /> Supprimer
            </Button>
          )}
          {can('events') && event && (
            <Button variant="secondary" onClick={() => onEdit(event)}>
              <Pencil className="size-4" /> Modifier
            </Button>
          )}
          {can('announcements') && event && isUpcoming(event.start) && announced?.length === 0 && (
            <Button variant="secondary" onClick={() => onAnnounce(event)}>
              <Megaphone className="size-4" /> Annoncer
            </Button>
          )}
          {can('planning') && entry.kind === 'plan' && (
            <ButtonLink to={`/services/plans/${entry.id}`} variant="secondary">
              <ExternalLink className="size-4" /> Voir le plan
            </ButtonLink>
          )}
          {can('attendance') && entry.checkInEnabled && (
            <ButtonLink to={`/calendar/check-in?event=${entry.id}`}>
              <UserCheck className="size-4" /> Pointage
            </ButtonLink>
          )}
        </>
      }
    >
      <ChoiceBadge list="eventCategories" id={entry.category} />
      <div className="mt-3 space-y-1.5 text-sm text-ink-soft">
        <div className="flex items-center gap-2">
          <Clock className="size-4" /> {formatLongDate(entry.start)} · {formatTimes(entry.start, entry.durationMin)}
        </div>
        {otherDays.length > 0 && (
          <div className="flex items-center gap-2">
            <CalendarRange className="size-4 shrink-0" /> <span className="min-w-0">Sur plusieurs jours : encore {plural(otherDays.length, 'autre jour', 'autres jours')} à venir, jusqu’au {formatShortDate(otherDays.at(-1)!.start)}</span>
          </div>
        )}
        {entry.location && (
          <div className="flex items-center gap-2">
            <MapPin className="size-4 shrink-0" /> <span className="min-w-0">{entry.location}</span>
          </div>
        )}
        {booked.length > 0 && (
          <div className="flex items-center gap-2">
            <DoorOpen className="size-4 shrink-0" /> <span className="min-w-0">{booked.join(', ')}</span>
          </div>
        )}
        {can('attendance') && entry.checkInEnabled && (
          <div className="flex items-center gap-2">
            <UserCheck className="size-4" /> {history.ready ? plural(attendance, 'présence enregistrée', 'présences enregistrées') : <HistoryPending inline error={history.error} retry={history.retry} />}
          </div>
        )}
        {announced?.map((a) => (
          <div key={a.id} className="flex items-center gap-2">
            <Megaphone className="size-4 shrink-0" /> <span className="min-w-0">Annoncé du {formatShortDate(a.startDate)} au {formatShortDate(a.endDate)}</span>
          </div>
        ))}
        {event?.registration && (
          <div className="flex items-center gap-2">
            <Ticket className="size-4" /> {seatsLabel(event.registration)}
            <Link to={`/calendar/events/${event.id}`} className="font-semibold text-(--accent) hover:underline">
              Voir les inscriptions
            </Link>
          </div>
        )}
      </div>
      {entry.description && <p className="mt-3 text-sm">{entry.description}</p>}
      {choosing && (
        <div className="mt-4 rounded-2xl border border-line p-4">
          <p className="text-sm font-semibold">Que voulez-vous supprimer ?</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="danger" size="sm" disabled={saving} onClick={remove}>
              Ce jour seulement
            </Button>
            <Button variant="danger" size="sm" disabled={saving} onClick={removeAll}>
              Ce jour et {otherDays.length > 1 ? `les ${otherDays.length} autres` : 'l’autre'} à venir
            </Button>
          </div>
        </div>
      )}
      {error && <ErrorMessage className="mt-3">{error}</ErrorMessage>}
    </Modal>
  )
}
