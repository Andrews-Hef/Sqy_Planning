import type { AssignedPart, RequestDesk } from '@rassemble/shared'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { Card, EmptyCard } from '../../components/ui/Card'
import { Field, Select } from '../../components/ui/Field'
import { SearchInput } from '../../components/ui/SearchInput'
import { Tabs } from '../../components/ui/Tabs'
import { addDays, mondayOf, todayIn } from '../../lib/churchTime'
import { api } from '../../lib/api'
import { byName, formatDateYear, formatLongDate, normalize } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { useConnectionStore } from '../../store/useConnectionStore'
import { PastList } from './PastList'
import { agendaParts, byNewest, inboxGroup, type InboxFilter, type ReadPage } from './requestUtils'
import { DecisionDialog, LatestMessage, PartActions, PartDetails, PartStatus, type DecisionOpening } from './RequestPart'

/** Stable for the same filters, as PastList needs. */
const useReadInbox = (departmentId: string, week?: string): ReadPage<AssignedPart> =>
  useCallback((after) => api.departmentRequests.pastInbox({ ...(departmentId && { departmentId }), ...(week && { week }) }, after), [departmentId, week])

export function RequestInbox({ desk }: { desk: RequestDesk }) {
  const { inbox } = desk
  const [view, setView] = useState<InboxFilter | 'agenda'>('todo')
  const [selection, setDepartment] = useState('')
  const [search, setSearch] = useState('')
  const [opening, setOpening] = useState<DecisionOpening>()
  // The inbox is withheld until the API answers again (departmentRequests.ts): an empty list would be false.
  const interrupted = useConnectionStore((s) => s.interrupted)
  // A department in the catalogue is no proof of receiving rights.
  const departments = [...desk.receives].sort(byName)
  const department = departments.some(({ id }) => id === selection) ? selection : ''
  const readDone = useReadInbox(department)
  const scoped = inbox.filter((part) => !department || part.departmentId === department)
  const found = (part: AssignedPart) => normalize(`${part.title} ${part.authorName} ${part.circuitName}`).includes(normalize(search.trim()))
  const items = view === 'todo' || view === 'waiting' ? scoped.filter((part) => found(part) && inboxGroup(part) === view).sort((a, b) => byNewest(b, a)) : []
  const cards = (parts: AssignedPart[]) => <div className="space-y-3">{parts.map((part) => <InboxCard key={part.id} part={part} onChoose={setOpening} />)}</div>

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Boîte de réception</h2>
        <p className="mt-1 text-sm text-ink-soft">Les volets transmis aux départements dont vous êtes destinataire.</p>
      </div>
      <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-2">
        {departments.length > 1 && <Field label="Département">
          <Select value={department} onChange={(e) => setDepartment(e.target.value)}>
            <option value="">Tous mes départements</option>
            {departments.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
          </Select>
        </Field>}
        <SearchInput aria-label="Rechercher dans ma boîte de réception" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher titre, auteur…" className={departments.length < 2 ? 'sm:col-span-2' : undefined} />
      </div>
      <Tabs value={view} onChange={setView} label="Demandes reçues" tabs={[
        { id: 'todo', label: 'À traiter', count: scoped.filter((p) => inboxGroup(p) === 'todo').length, urgent: scoped.some((p) => inboxGroup(p) === 'todo') },
        { id: 'waiting', label: 'En attente', count: scoped.filter((p) => inboxGroup(p) === 'waiting').length },
        { id: 'agenda', label: 'Agenda', icon: CalendarDays },
        { id: 'done', label: 'Terminées' },
      ]}>
        {interrupted ? <EmptyCard>Connexion interrompue. Vos volets s’afficheront dès son retour.</EmptyCard>
          : view === 'agenda' ? <RequestAgenda desk={desk} inbox={scoped} department={department} keep={found} />
          : view === 'done' ? <PastList key={department} read={readDone} source={desk} keep={found} empty="Aucun volet terminé.">{cards}</PastList>
          : items.length ? cards(items) : <EmptyCard>{view === 'todo' ? 'Aucun volet à traiter.' : 'Aucun volet en attente.'}</EmptyCard>}
      </Tabs>
      {opening && <DecisionDialog part={inbox.find((part) => part.id === opening.id)} opening={opening} role="recipient" onClose={() => setOpening(undefined)} />}
    </div>
  )
}

export function InboxCard({ part, onChoose }: { part: AssignedPart; onChoose: (opening: DecisionOpening) => void }) {
  return (
    <Card className="space-y-3 p-4">
      <div className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <Badge tone="blue" className="max-w-full whitespace-normal break-words">{part.departmentName}</Badge>
          <PartStatus part={part} />
        </div>
        <div>
          <h3 className="break-words font-semibold">{part.title}</h3>
          <p className="mt-0.5 break-words text-sm text-ink-soft">{part.circuitName} · {part.authorName}</p>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-soft">
          <span>Envoyé le {formatDateYear(part.createdAt)}</span>
          {part.eventDate && <span className="flex items-center gap-1"><CalendarDays className="size-3.5 shrink-0" aria-hidden /> Date souhaitée : {formatDateYear(part.eventDate)}</span>}
        </div>
      </div>
      <div className="space-y-3 border-t border-line pt-3">
        <LatestMessage part={part} />
        <PartDetails part={part} />
        <PartActions part={part} role="recipient" onChoose={onChoose} />
      </div>
    </Card>
  )
}

/** The desk holds what is accepted from today on. A week that starts earlier is read on demand, whole. */
function RequestAgenda({ desk, inbox, department, keep }: { desk: RequestDesk; inbox: AssignedPart[]; department: string; keep: (part: AssignedPart) => boolean }) {
  const timeZone = useAppStore((s) => s.timeZone)
  const today = todayIn(timeZone)
  const [monday, setMonday] = useState(() => mondayOf(today))
  const readWeek = useReadInbox(department, monday)

  return (
    <div className="space-y-3">
      <Card className="space-y-2 p-3">
        <div className="flex items-center justify-between gap-1">
          <IconButton aria-label="Semaine précédente" onClick={() => setMonday(addDays(monday, -7))}><ChevronLeft className="size-5" /></IconButton>
          <p className="flex-1 text-center text-sm font-semibold">Du {formatDateYear(monday)} au {formatDateYear(addDays(monday, 6))}</p>
          <IconButton aria-label="Semaine suivante" onClick={() => setMonday(addDays(monday, 7))}><ChevronRight className="size-5" /></IconButton>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-ink-soft">Volets acceptés datés de la semaine.</p>
          <Button size="sm" variant="ghost" onClick={() => setMonday(mondayOf(today))}>Cette semaine</Button>
        </div>
      </Card>
      {monday < today
        ? <PastList key={`${department} ${monday}`} read={readWeek} source={desk} keep={keep} empty={NO_PART}>{(parts) => <AgendaWeek parts={parts} monday={monday} />}</PastList>
        : <AgendaWeek parts={inbox.filter(keep)} monday={monday} />}
      <p className="text-xs text-ink-soft">Cet agenda reflète les accords sur vos volets. Les réservations de salles et la diffusion des annonces se gèrent dans leurs outils habituels.</p>
    </div>
  )
}

const NO_PART = 'Aucun volet confirmé et daté pour cette semaine.'

function AgendaWeek({ parts, monday }: { parts: AssignedPart[]; monday: string }) {
  const week = agendaParts(parts, monday)
  if (!week.length) return <EmptyCard>{NO_PART}</EmptyCard>
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((day) => {
    const parts = week.filter((part) => part.eventDate === day)
    if (!parts.length) return null
    return <section key={day} className="space-y-2">
      <h3 className="font-semibold text-ink-soft">{formatLongDate(day)}</h3>
      <Card className="divide-y divide-line">
        {parts.map((part) => <div key={part.id} className="flex items-start gap-3 p-3">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-green-50 text-green-700"><CalendarDays className="size-4" aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <p className="break-words font-medium">{part.title}</p>
            <p className="break-words text-sm text-ink-soft">{part.departmentName} · {part.authorName}</p>
          </div>
          <PartStatus part={part} />
        </div>)}
      </Card>
    </section>
  })
}
