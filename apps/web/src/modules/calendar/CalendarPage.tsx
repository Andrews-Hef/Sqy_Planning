import type { CalendarEvent } from '@rassemble/shared'
import { CalendarPlus, ChevronLeft, ChevronRight, Clock, DoorOpen, ExternalLink, MapPin, Pencil, Ticket, Trash2, UserCheck } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, IconButton } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'
import { PageHeader } from '../../components/ui/PageHeader'
import { addMinutes, cn, formatLongDate, formatShortDate, formatTime, isUpcoming } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { CalendarTabs } from './CalendarTabs'
import { EVENT_CATEGORIES, monthGrid, sameDay, seatsLabel, useCalendarEntries, type CalendarEntry } from './calendarUtils'
import { EventFormModal } from './EventFormModal'
import { deletionNotice } from './headcountUtils'

const monthLabel = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' })
const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']

export function CalendarPage() {
  const entries = useCalendarEntries()
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const [selectedDay, setSelectedDay] = useState(() => new Date())
  const [creating, setCreating] = useState(false)
  const [opened, setOpened] = useState<CalendarEntry | null>(null)
  const [editing, setEditing] = useState<CalendarEvent | null>(null)

  const today = new Date()
  const days = useMemo(() => monthGrid(month), [month])
  const byDay = useMemo(() => {
    const map = new Map<string, CalendarEntry[]>()
    for (const e of entries) {
      const d = new Date(e.start)
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
      map.set(key, [...(map.get(key) ?? []), e])
    }
    return map
  }, [entries])
  const entriesOn = (d: Date) => byDay.get(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`) ?? []

  const shiftMonth = (delta: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1))
  const upcoming = entries.filter((e) => isUpcoming(e.start)).slice(0, 6)
  const selectedEntries = entriesOn(selectedDay)

  return (
    <>
      <PageHeader
        title="Agenda & présences"
        subtitle="Événements à venir et pointage des arrivées"
        actions={
          <Button onClick={() => setCreating(true)}>
            <CalendarPlus className="size-4" /> Nouvel événement
          </Button>
        }
      />
      <CalendarTabs />

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <div className="flex items-center gap-2 border-b border-line px-5 py-3">
            <h2 className="flex-1 text-lg font-semibold capitalize">{monthLabel.format(month)}</h2>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setMonth(new Date(today.getFullYear(), today.getMonth(), 1))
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

          <div className="grid grid-cols-7 border-b border-line text-center text-xs font-semibold text-ink-soft uppercase">
            {WEEKDAYS.map((d) => (
              <div key={d} className="py-2">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((d, i) => {
              const inMonth = d.getMonth() === month.getMonth()
              const isToday = sameDay(d, today)
              const isSelected = sameDay(d, selectedDay)
              const list = entriesOn(d)
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => setSelectedDay(d)}
                  aria-label={`${formatLongDate(d.toISOString())}, ${list.length} événement(s)`}
                  aria-pressed={isSelected}
                  className={cn(
                    'flex min-h-24 flex-col items-stretch gap-1 border-r border-b border-line p-1.5 text-left transition hover:bg-slate-50',
                    i % 7 === 6 && 'border-r-0',
                    i >= 35 && 'border-b-0',
                    !inMonth && 'bg-slate-50/60 text-slate-400',
                    isSelected && 'bg-(--accent)/5 ring-2 ring-(--accent) ring-inset',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-6 items-center justify-center self-end rounded-full text-xs font-semibold',
                      isToday && 'bg-(--accent) text-white',
                    )}
                  >
                    {d.getDate()}
                  </span>
                  {list.slice(0, 2).map((e) => (
                    <span key={e.id} className={cn('truncate rounded border px-1 py-0.5 text-[11px] font-medium', EVENT_CATEGORIES[e.category].chip)}>
                      {formatTime(e.start)} {e.title}
                    </span>
                  ))}
                  {list.length > 2 && <span className="px-1 text-[11px] text-ink-soft">+{list.length - 2} autre(s)</span>}
                </button>
              )
            })}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-5 py-3 text-xs text-ink-soft">
            {Object.values(EVENT_CATEGORIES).map((c) => (
              <span key={c.label} className="inline-flex items-center gap-1.5">
                <span className={cn('size-2 rounded-full', c.dot)} /> {c.label}
              </span>
            ))}
          </div>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title={formatLongDate(selectedDay.toISOString())} subtitle={`${selectedEntries.length} événement(s)`} />
            <EntryList entries={selectedEntries} onOpen={setOpened} empty="Rien de prévu ce jour-là." />
          </Card>
          <Card>
            <CardHeader title="Prochains événements" />
            <EntryList entries={upcoming} onOpen={setOpened} showDate empty="Aucun événement à venir." />
          </Card>
        </div>
      </div>

      <EventFormModal open={creating} onClose={() => setCreating(false)} defaultDate={selectedDay} />
      <EntryModal
        entry={opened}
        onClose={() => setOpened(null)}
        onEdit={(event) => {
          setOpened(null)
          setEditing(event)
        }}
      />
      <EventFormModal open={editing !== null} onClose={() => setEditing(null)} event={editing ?? undefined} />
    </>
  )
}

function EntryList({ entries, onOpen, showDate, empty }: { entries: CalendarEntry[]; onOpen: (e: CalendarEntry) => void; showDate?: boolean; empty: string }) {
  if (entries.length === 0) return <p className="px-5 py-6 text-center text-sm text-ink-soft">{empty}</p>
  return (
    <ul className="divide-y divide-line">
      {entries.map((e) => (
        <li key={e.id}>
          <button type="button" onClick={() => onOpen(e)} className="flex w-full items-start gap-3 px-5 py-3 text-left transition hover:bg-slate-50">
            <span className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', EVENT_CATEGORIES[e.category].dot)} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{e.title}</div>
              <div className="text-sm text-ink-soft">
                {showDate && `${formatShortDate(e.start)} · `}
                {formatTime(e.start)} – {formatTime(addMinutes(e.start, e.durationMin))}
                {e.location && ` · ${e.location}`}
              </div>
            </div>
          </button>
        </li>
      ))}
    </ul>
  )
}

function EntryModal({ entry, onClose, onEdit }: { entry: CalendarEntry | null; onClose: () => void; onEdit: (event: CalendarEvent) => void }) {
  const removeEvent = useAppStore((s) => s.removeEvent)
  const attendance = useAppStore((s) => (entry ? s.checkIns.filter((c) => c.eventId === entry.id).length : 0))
  const event = useAppStore((s) => (entry?.kind === 'event' ? s.events.find((e) => e.id === entry.id) : undefined))
  const resources = useAppStore((s) => s.resources)
  const headcounts = useAppStore((s) => s.headcounts)
  if (!entry) return null
  const booked = (event?.bookings ?? [])
    .map((b) => {
      const r = resources.find((x) => x.id === b.resourceId)
      return r ? (r.kind === 'equipment' ? `${r.name} × ${b.quantity}` : r.name) : null
    })
    .filter(Boolean)
  const cat = EVENT_CATEGORIES[entry.category]

  return (
    <Modal
      open
      onClose={onClose}
      title={entry.title}
      footer={
        <>
          {entry.kind === 'event' && (
            <Button
              variant="danger"
              className="mr-auto"
              onClick={() => {
                if (confirm(`Supprimer « ${entry.title} » ?${deletionNotice(headcounts, entry.id)}`)) {
                  removeEvent(entry.id)
                  onClose()
                }
              }}
            >
              <Trash2 className="size-4" /> Supprimer
            </Button>
          )}
          {event && (
            <Button variant="secondary" onClick={() => onEdit(event)}>
              <Pencil className="size-4" /> Modifier
            </Button>
          )}
          {entry.kind === 'plan' && (
            <Link to={`/services/plans/${entry.id}`}>
              <Button variant="secondary">
                <ExternalLink className="size-4" /> Voir le plan
              </Button>
            </Link>
          )}
          {entry.checkInEnabled && (
            <Link to={`/calendar/check-in?event=${entry.id}`}>
              <Button>
                <UserCheck className="size-4" /> Pointage
              </Button>
            </Link>
          )}
        </>
      }
    >
      <span className={cn('rounded-full border px-2 py-0.5 text-xs font-semibold', cat.chip)}>{cat.label}</span>
      <div className="mt-3 space-y-1.5 text-sm text-ink-soft">
        <div className="flex items-center gap-2">
          <Clock className="size-4" /> {formatLongDate(entry.start)} · {formatTime(entry.start)} – {formatTime(addMinutes(entry.start, entry.durationMin))}
        </div>
        {entry.location && (
          <div className="flex items-center gap-2">
            <MapPin className="size-4" /> {entry.location}
          </div>
        )}
        {booked.length > 0 && (
          <div className="flex items-center gap-2">
            <DoorOpen className="size-4" /> {booked.join(', ')}
          </div>
        )}
        {entry.checkInEnabled && (
          <div className="flex items-center gap-2">
            <UserCheck className="size-4" /> {attendance} présence(s) enregistrée(s)
          </div>
        )}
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
    </Modal>
  )
}
