import { CalendarPlus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../components/ui/Button'
import { Card, EmptyCard } from '../components/ui/Card'
import { formatRelative } from '../lib/format'
import { EventRequestCard } from '../modules/calendar/EventRequestCard'
import { REQUEST_LIMITS, splitRequests } from '../modules/calendar/eventRequestUtils'
import { useAppStore } from '../store/useAppStore'
import { EventRequestForm } from './EventRequestForm'

/** Member view: propose an event, follow my requests, withdraw one while it is pending. */
export function MyEventRequests() {
  const requests = useAppStore((s) => s.eventRequests)
  const me = useAppStore((s) => s.currentUserId)
  const removeEventRequest = useAppStore((s) => s.removeEventRequest)
  const [proposing, setProposing] = useState(false)
  // An admin's store also holds everyone else's requests.
  const { pending, reviewed } = splitRequests(requests.filter((r) => r.authorId === me))
  const full = pending.length >= REQUEST_LIMITS.pending

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Mes propositions</h2>
        {!proposing && (
          <Button size="sm" disabled={full} onClick={() => setProposing(true)}>
            <CalendarPlus className="size-4" /> Proposer un événement
          </Button>
        )}
      </div>
      {full && <p className="mb-3 text-sm text-ink-soft">Vous avez {REQUEST_LIMITS.pending} demandes en attente : attendez une réponse ou retirez-en une.</p>}

      {proposing && (
        <Card className="mb-3 p-4">
          <h3 className="mb-3 font-semibold">Proposer un événement</h3>
          <EventRequestForm onSent={() => setProposing(false)} onCancel={() => setProposing(false)} />
        </Card>
      )}

      {pending.length + reviewed.length === 0 ? (
        <EmptyCard>Proposez un événement : les responsables le relisent avant de l’ajouter à l’agenda.</EmptyCard>
      ) : (
        <div className="space-y-3">
          {pending.map((r) => (
            <EventRequestCard key={r.id} request={r} meta={r.createdAt && `Envoyée ${formatRelative(r.createdAt)}`}>
              <Button size="sm" variant="danger" aria-label={`Retirer « ${r.title} »`} onClick={() => confirm(`Retirer votre demande « ${r.title} » ?`) && removeEventRequest(r.id)}>
                <Trash2 className="size-4" /> Retirer
              </Button>
            </EventRequestCard>
          ))}
          {reviewed.map((r) => (
            <EventRequestCard key={r.id} request={r} />
          ))}
        </div>
      )}
    </section>
  )
}
