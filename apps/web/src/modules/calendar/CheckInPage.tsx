import { CalendarX, Check, RotateCcw, UserPlus } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Avatar } from '../../components/ui/Avatar'
import { MembershipBadge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Input, Select } from '../../components/ui/Field'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { SearchInput } from '../../components/ui/SearchInput'
import { todayIn } from '../../lib/churchTime'
import { formatShortDate, formatTime, fullName, normalize } from '../../lib/format'
import { useAccess } from '../../app/useAccess'
import { bothHistories, useHistory, usePastPlans } from '../../lib/useHistory'
import { useSave } from '../../lib/useSave'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { CalendarTabs } from './CalendarTabs'
import { isBeforePlans } from '../services/planUtils'
import { useCalendarEntries } from './calendarUtils'

const DAY = 86_400_000

/** Fast check-in station: pick an event, search a name, tap to check in. */
export function CheckInPage() {
  const { can } = useAccess()
  const entries = useCalendarEntries()
  const people = useAppStore((s) => s.people)
  const allCheckIns = useAppStore((s) => s.checkIns)
  const checkIn = useAppStore((s) => s.checkIn)
  const undoCheckIn = useAppStore((s) => s.undoCheckIn)
  const addPerson = useAppStore((s) => s.addPerson)
  const timeZone = useAppStore((s) => s.timeZone)
  const peopleById = usePeopleById()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [visitor, setVisitor] = useState({ firstName: '', lastName: '' })
  const { error, saving, save } = useSave()

  // Check-in-able entries from a week ago to two weeks ahead.
  const [now] = useState(() => Date.now())
  const candidates = useMemo(
    () =>
      entries.filter((e) => {
        const t = new Date(e.start).getTime()
        return e.checkInEnabled && t > now - 7 * DAY && t < now + 14 * DAY
      }),
    [entries, now],
  )
  // Default: the event in progress, else the next one, else the last one.
  const fallback = candidates.find((e) => new Date(e.start).getTime() + e.durationMin * 60_000 > now) ?? candidates.at(-1)
  const asked = params.get('event')
  const found = entries.find((e) => e.id === asked)
  // Asked for an old service, or one not received: never show another one in its place meanwhile.
  const plans = usePastPlans(useAppStore((s) => !s.plansSince || (asked !== null && (!found || (found.kind === 'plan' && isBeforePlans(found.start, s.plansSince, s.timeZone))))))
  // It brings the event itself when it is an old one.
  const askedHistory = useHistory(asked ? `events/${asked}` : undefined)
  const past = asked && !found ? bothHistories(plans, askedHistory) : plans
  const event = past.ready ? (found ?? fallback) : undefined
  const otherHistory = useHistory(event && event.id !== asked ? `events/${event.id}` : undefined)
  const history = event?.id === asked ? askedHistory : otherHistory

  const checkIns = useMemo(
    () => (event ? allCheckIns.filter((c) => c.eventId === event.id).sort((a, b) => (b.checkedInAt ?? b.date).localeCompare(a.checkedInAt ?? a.date)) : []),
    [allCheckIns, event],
  )
  const present = new Set(checkIns.map((c) => c.personId))

  const results = useMemo(() => {
    const q = normalize(query.trim())
    if (!q) return []
    return people.filter((p) => normalize(fullName(p)).includes(q)).slice(0, 8)
  }, [people, query])

  if (!past.ready) {
    return (
      <>
        <PageHeader title="Agenda & présences" subtitle="Événements à venir et pointage des arrivées" />
        <CalendarTabs />
        <HistoryPending error={past.error} retry={past.retry} />
      </>
    )
  }

  if (!event) {
    return (
      <>
        <PageHeader title="Agenda & présences" subtitle="Événements à venir et pointage des arrivées" />
        <CalendarTabs />
        <Card>
          <EmptyState icon={<CalendarX className="size-6" />} title="Aucun événement à pointer">
            Activez le check-in sur un événement des deux prochaines semaines.
          </EmptyState>
        </Card>
      </>
    )
  }

  const doCheckIn = (personId: string) => {
    checkIn({ personId, eventId: event.id, eventName: event.title, date: event.start })
    setQuery('')
  }

  const addVisitor = async (e: FormEvent) => {
    e.preventDefault()
    if (!visitor.firstName.trim() || !visitor.lastName.trim()) return
    const person = {
      firstName: visitor.firstName.trim(),
      lastName: visitor.lastName.trim(),
      gender: 'F' as const,
      email: '',
      phone: '',
      address: '',
      city: '',
      status: 'visiteur' as const,
      tags: ['Nouveau'],
      joinedAt: todayIn(timeZone),
    }
    if (await save(async (id) => doCheckIn(await addPerson(person, id)))) setVisitor({ firstName: '', lastName: '' })
  }

  const newcomers = checkIns.filter((c) => peopleById.get(c.personId)?.status === 'visiteur').length

  return (
    <>
      <PageHeader title="Agenda & présences" subtitle="Événements à venir et pointage des arrivées" />
      <CalendarTabs />

      <Card className="mb-6 flex flex-wrap items-center gap-4 p-5">
        <div className="min-w-64 flex-1">
          <label htmlFor="checkin-event" className="mb-1.5 block text-sm font-medium">
            Événement
          </label>
          <Select id="checkin-event" value={event.id} onChange={(e) => setParams({ event: e.target.value })}>
            {candidates.map((e) => (
              <option key={e.id} value={e.id}>
                {formatShortDate(e.start)} · {formatTime(e.start)} — {e.title}
              </option>
            ))}
            {!candidates.some((c) => c.id === event.id) && <option value={event.id}>{`${formatShortDate(event.start)} · ${formatTime(event.start)} — ${event.title}`}</option>}
          </Select>
        </div>
        <div className="flex gap-3">
          <Counter label="Présents" value={history.ready ? checkIns.length : '…'} />
          <Counter label="Visiteurs" value={history.ready ? newcomers : '…'} />
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <Card className="p-5">
            <SearchInput
              large
              autoFocus
              aria-label="Rechercher une personne à pointer"
              placeholder="Tapez un nom pour pointer une arrivée…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                // Enter checks in the first not-yet-present match.
                const first = results.find((p) => !present.has(p.id))
                if (e.key === 'Enter' && first && history.ready) doCheckIn(first.id)
              }}
            />
            {query.trim() && !history.ready && <HistoryPending error={history.error} retry={history.retry} />}
            {query.trim() && history.ready && (
              <ul className="mt-3 divide-y divide-line">
                {results.map((p) => {
                  const here = present.has(p.id)
                  return (
                    <li key={p.id} className="flex items-center gap-3 py-2.5">
                      <Avatar person={p} />
                      <div className="min-w-0 flex-1">
                        <div className="font-medium">{fullName(p)}</div>
                        <MembershipBadge status={p.status} />
                      </div>
                      {here ? (
                        <span className="inline-flex items-center gap-1 text-sm font-semibold text-green-600">
                          <Check className="size-4" /> Présent(e)
                        </span>
                      ) : (
                        <Button aria-label={`Pointer ${fullName(p)}`} onClick={() => doCheckIn(p.id)}>
                          <Check className="size-4" /> Pointer
                        </Button>
                      )}
                    </li>
                  )
                })}
                {results.length === 0 && <li className="py-4 text-center text-sm text-ink-soft">Aucune personne trouvée.{can('people') && ' Ajoutez un visiteur ci-dessous.'}</li>}
              </ul>
            )}
          </Card>

          {can('people') && <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 font-semibold">
              <UserPlus className="size-4 text-(--accent)" /> Nouveau visiteur
            </h2>
            <form onSubmit={addVisitor} className="flex flex-wrap gap-2">
              <Input aria-label="Prénom" placeholder="Prénom" value={visitor.firstName} onChange={(e) => setVisitor({ ...visitor, firstName: e.target.value })} className="min-w-36 flex-1" />
              <Input aria-label="Nom" placeholder="Nom" value={visitor.lastName} onChange={(e) => setVisitor({ ...visitor, lastName: e.target.value })} className="min-w-36 flex-1" />
              <Button type="submit" disabled={!visitor.firstName.trim() || !visitor.lastName.trim() || saving}>
                Créer et pointer
              </Button>
            </form>
          </Card>}
          {error && <ErrorMessage className="mt-3">{error}</ErrorMessage>}
        </div>

        <Card className="lg:col-span-2">
          <div className="border-b border-line px-5 py-4">
            <h2 className="font-semibold">Arrivées</h2>
            <p className="text-sm text-ink-soft">{event.title}</p>
          </div>
          {!history.ready && <HistoryPending error={history.error} retry={history.retry} />}
          <ul className="max-h-[520px] divide-y divide-line overflow-y-auto" hidden={!history.ready}>
            {checkIns.map((c) => {
              const p = peopleById.get(c.personId)
              if (!p) return null
              return (
                <li key={c.id} className="flex items-center gap-3 px-5 py-2.5">
                  <Avatar person={p} size="sm" />
                  <span className="flex-1 truncate text-sm font-medium">{fullName(p)}</span>
                  {c.checkedInAt && <span className="text-xs text-ink-soft tabular-nums">{formatTime(c.checkedInAt)}</span>}
                  <IconButton aria-label={`Annuler le pointage de ${fullName(p)}`} onClick={() => undoCheckIn(c.id)}>
                    <RotateCcw className="size-3.5" />
                  </IconButton>
                </li>
              )
            })}
            {checkIns.length === 0 && <li className="px-5 py-10 text-center text-sm text-ink-soft">Aucune arrivée pour l’instant.</li>}
          </ul>
        </Card>
      </div>
    </>
  )
}

function Counter({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-2xl bg-(--accent)/8 px-5 py-2 text-center">
      <div className="text-2xl font-bold text-(--accent) tabular-nums">{value}</div>
      <div className="text-xs text-ink-soft">{label}</div>
    </div>
  )
}
