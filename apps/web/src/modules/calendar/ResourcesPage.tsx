import type { CalendarEvent, Resource, ResourceKind } from '@rassemble/shared'
import { ChevronLeft, ChevronRight, DoorOpen, Package, Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { Button, IconButton } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { Field, Input, Textarea } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { addMinutes, cn, formatTime } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { CalendarTabs } from './CalendarTabs'
import { EVENT_CATEGORIES, overlaps, sameDay } from './calendarUtils'

const dayLabel = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric' })
const rangeLabel = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' })

/** Monday 00:00 of the week containing `d`. */
function mondayOf(d: Date) {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7))
  return m
}

export function ResourcesPage() {
  const resources = useAppStore((s) => s.resources)
  const [editing, setEditing] = useState<Resource | 'room' | 'equipment' | null>(null)

  return (
    <>
      <PageHeader
        title="Agenda & présences"
        subtitle="Salles et matériel réservés pour les événements"
        actions={
          <>
            <Button variant="secondary" onClick={() => setEditing('equipment')}>
              <Package className="size-4" /> Ajouter du matériel
            </Button>
            <Button onClick={() => setEditing('room')}>
              <Plus className="size-4" /> Ajouter une salle
            </Button>
          </>
        }
      />
      <CalendarTabs />

      {resources.length === 0 ? (
        <Card>
          <EmptyState icon={<DoorOpen className="size-6" />} title="Aucune salle ni matériel">
            Enregistrez les salles de l’église (auditorium, salles de réunion, cuisine…) et le matériel qu’on prête (vidéoprojecteur, tables, sono…). Vous les réserverez ensuite
            depuis chaque événement, sans risque de double réservation.
          </EmptyState>
        </Card>
      ) : (
        <div className="space-y-6">
          <WeekPlanning />
          <div className="grid gap-6 lg:grid-cols-2">
            <ResourceList kind="room" onEdit={setEditing} />
            <ResourceList kind="equipment" onEdit={setEditing} />
          </div>
        </div>
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={typeof editing === 'object' && editing ? `Modifier « ${editing.name} »` : editing === 'equipment' ? 'Nouveau matériel' : 'Nouvelle salle'}
      >
        {editing && <ResourceForm resource={typeof editing === 'object' ? editing : undefined} kind={typeof editing === 'object' ? editing.kind : editing} onDone={() => setEditing(null)} />}
      </Modal>
    </>
  )
}

/** One row per resource, one column per day: what is booked when. */
function WeekPlanning() {
  const resources = useAppStore((s) => s.resources)
  const events = useAppStore((s) => s.events)
  const [monday, setMonday] = useState(() => mondayOf(new Date()))
  const days = Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i))
  const shift = (weeks: number) => setMonday((m) => new Date(m.getFullYear(), m.getMonth(), m.getDate() + weeks * 7))
  const [today] = useState(() => new Date())

  const weekEvents = useMemo(() => {
    const start = monday.getTime()
    const end = start + 7 * 86_400_000
    return events.filter((e) => e.bookings.length > 0 && new Date(e.start).getTime() < end && new Date(e.start).getTime() + e.durationMin * 60_000 > start)
  }, [events, monday])

  /** Events of `day` that book `resource`, flagged when they clash with another one. */
  const cell = (resource: Resource, day: Date) => {
    const list = weekEvents.filter((e) => sameDay(new Date(e.start), day) && e.bookings.some((b) => b.resourceId === resource.id))
    const used = (e: CalendarEvent) => e.bookings.find((b) => b.resourceId === resource.id)?.quantity ?? 0
    return list.map((e) => {
      const together = weekEvents.filter((o) => o.bookings.some((b) => b.resourceId === resource.id) && overlaps(e, o))
      const total = together.reduce((n, o) => n + used(o), 0)
      return { event: e, quantity: used(e), clash: total > resource.quantity }
    })
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
        <h2 className="flex-1 text-lg font-semibold">
          Semaine du {rangeLabel.format(days[0])} au {rangeLabel.format(days[6])}
        </h2>
        <Button variant="secondary" size="sm" onClick={() => setMonday(mondayOf(new Date()))}>
          Cette semaine
        </Button>
        <IconButton aria-label="Semaine précédente" onClick={() => shift(-1)}>
          <ChevronLeft className="size-4" />
        </IconButton>
        <IconButton aria-label="Semaine suivante" onClick={() => shift(1)}>
          <ChevronRight className="size-4" />
        </IconButton>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] table-fixed text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-ink-soft">
              <th className="w-44 px-4 py-2 text-left font-semibold">Salle / matériel</th>
              {days.map((d) => (
                <th key={d.toISOString()} className={cn('px-1.5 py-2 text-center font-semibold capitalize', sameDay(d, today) && 'text-(--accent)')}>
                  {dayLabel.format(d)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {resources.map((r) => (
              <tr key={r.id} className="align-top">
                <th scope="row" className="px-4 py-2 text-left font-medium">
                  <span className="flex items-center gap-1.5">
                    {r.kind === 'room' ? <DoorOpen className="size-3.5 shrink-0 text-ink-soft" /> : <Package className="size-3.5 shrink-0 text-ink-soft" />}
                    <span className="truncate">{r.name}</span>
                  </span>
                  {r.kind === 'equipment' && <span className="text-xs font-normal text-ink-soft">{r.quantity} en tout</span>}
                </th>
                {days.map((d) => (
                  <td key={d.toISOString()} className={cn('px-1 py-1.5', sameDay(d, today) && 'bg-(--accent)/5')}>
                    <div className="space-y-1">
                      {cell(r, d).map(({ event, quantity, clash }) => (
                        <div
                          key={event.id}
                          title={`${event.title} · ${formatTime(event.start)}–${formatTime(addMinutes(event.start, event.durationMin))}${clash ? ' · conflit de réservation' : ''}`}
                          className={cn('rounded border px-1.5 py-1 text-[11px] leading-tight', clash ? 'border-red-300 bg-red-50 text-red-800' : EVENT_CATEGORIES[event.category].chip)}
                        >
                          <span className="block font-semibold">
                            {formatTime(event.start)}–{formatTime(addMinutes(event.start, event.durationMin))}
                          </span>
                          <span className="line-clamp-2">
                            {event.title}
                            {r.kind === 'equipment' && ` (×${quantity})`}
                          </span>
                        </div>
                      ))}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-line px-5 py-2.5 text-xs text-ink-soft">
        Les réservations se font depuis chaque événement (Agenda → un événement → Modifier). Les célébrations des plans ne réservent pas encore de salle.
      </p>
    </Card>
  )
}

function ResourceList({ kind, onEdit }: { kind: ResourceKind; onEdit: (r: Resource) => void }) {
  const all = useAppStore((s) => s.resources)
  const resources = all.filter((r) => r.kind === kind)
  const events = useAppStore((s) => s.events)
  const removeResource = useAppStore((s) => s.removeResource)
  const [now] = useState(() => Date.now())

  const remove = (r: Resource) => {
    const upcoming = events.filter((e) => new Date(e.start).getTime() > now && e.bookings.some((b) => b.resourceId === r.id)).length
    const warn = upcoming ? ` Elle est réservée pour ${upcoming} événement(s) à venir : ces réservations seront retirées.` : ''
    if (confirm(`Supprimer « ${r.name} » ?${warn}`)) removeResource(r.id)
  }

  return (
    <Card>
      <CardHeader title={kind === 'room' ? 'Salles' : 'Matériel'} subtitle={`${resources.length} ${kind === 'room' ? 'salle(s)' : 'élément(s)'}`} />
      {resources.length === 0 ? (
        <p className="px-5 py-6 text-center text-sm text-ink-soft">{kind === 'room' ? 'Aucune salle.' : 'Aucun matériel.'}</p>
      ) : (
        <ul className="divide-y divide-line">
          {resources.map((r) => {
            const next = events.find((e) => new Date(e.start).getTime() > now && e.bookings.some((b) => b.resourceId === r.id))
            return (
              <li key={r.id} className="flex items-start gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {r.name}
                    <span className="ml-2 text-sm font-normal text-ink-soft">
                      {kind === 'room' ? (r.capacity ? `${r.capacity} pers.` : '') : `× ${r.quantity}`}
                    </span>
                  </p>
                  {r.description && <p className="text-sm text-ink-soft">{r.description}</p>}
                  <p className="mt-0.5 text-xs text-ink-soft">{next ? `Prochaine réservation : ${next.title}, ${formatTime(next.start)} le ${new Date(next.start).toLocaleDateString('fr-FR')}` : 'Aucune réservation à venir'}</p>
                </div>
                <IconButton aria-label={`Modifier ${r.name}`} onClick={() => onEdit(r)}>
                  <Pencil className="size-4" />
                </IconButton>
                <IconButton aria-label={`Supprimer ${r.name}`} className="hover:text-red-600" onClick={() => remove(r)}>
                  <Trash2 className="size-4" />
                </IconButton>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

function ResourceForm({ resource, kind, onDone }: { resource?: Resource; kind: ResourceKind; onDone: () => void }) {
  const addResource = useAppStore((s) => s.addResource)
  const updateResource = useAppStore((s) => s.updateResource)
  const [name, setName] = useState(resource?.name ?? '')
  const [description, setDescription] = useState(resource?.description ?? '')
  const [capacity, setCapacity] = useState(resource?.capacity?.toString() ?? '')
  const [quantity, setQuantity] = useState(resource?.quantity ?? 1)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    const input = {
      name: name.trim(),
      kind,
      description: description.trim(),
      capacity: kind === 'room' && capacity ? Math.max(1, Number(capacity)) : undefined,
      quantity: kind === 'room' ? 1 : Math.max(1, quantity),
    }
    if (resource) updateResource(resource.id, input)
    else addResource(input)
    onDone()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Nom">
        <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required placeholder={kind === 'room' ? 'Salle 2' : 'Vidéoprojecteur'} />
      </Field>
      {kind === 'room' ? (
        <Field label="Capacité (personnes, facultatif)">
          <Input type="number" min={1} value={capacity} onChange={(e) => setCapacity(e.target.value)} />
        </Field>
      ) : (
        <Field label="Nombre d’exemplaires">
          <Input type="number" min={1} max={10000} value={quantity} onChange={(e) => setQuantity(Number(e.target.value) || 1)} />
        </Field>
      )}
      <Field label="Description (facultatif)">
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} placeholder={kind === 'room' ? 'Étage, équipements…' : 'Où le trouver, accessoires…'} />
      </Field>
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onDone}>
          Annuler
        </Button>
        <Button type="submit" disabled={!name.trim()}>
          {resource ? 'Enregistrer' : 'Ajouter'}
        </Button>
      </div>
    </form>
  )
}
