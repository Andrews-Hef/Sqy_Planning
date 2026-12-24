import type { EventRequest } from '@rassemble/shared'
import { Check, Inbox, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { RefuseModal } from '../../components/requests/RefuseModal'
import { RequestAuthor } from '../../components/requests/RequestAuthor'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { useAppStore } from '../../store/useAppStore'
import { CalendarTabs } from './CalendarTabs'
import { EventForm } from './EventFormModal'
import { EventRequestCard } from './EventRequestCard'
import { eventFromRequest, splitRequests } from './eventRequestUtils'

/** Admin: events proposed by members, to accept (corrected if needed) or refuse. */
export function EventRequestsPage() {
  const requests = useAppStore((s) => s.eventRequests)
  const removeEventRequest = useAppStore((s) => s.removeEventRequest)
  const { pending, reviewed } = splitRequests(requests)

  return (
    <>
      <PageHeader title="Agenda & présences" subtitle="Événements proposés par les membres" />
      <CalendarTabs />

      <section className="mb-8">
        <h2 className="mb-3 font-semibold">À traiter</h2>
        {pending.length === 0 ? (
          <Card>
            <EmptyState icon={<Inbox className="size-6" />} title="Tout est traité">
              Les événements proposés depuis le portail apparaîtront ici.
            </EmptyState>
          </Card>
        ) : (
          <div className="space-y-3">
            {pending.map((r) => (
              <PendingRequest key={r.id} request={r} />
            ))}
          </div>
        )}
      </section>

      {reviewed.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold">Traitées</h2>
          <div className="space-y-3">
            {reviewed.map((r) => (
              <EventRequestCard key={r.id} request={r} meta={<RequestAuthor request={r} />}>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Supprimer la demande « ${r.title} »`}
                  onClick={() => confirm(`Supprimer la demande « ${r.title} » ? L’agenda ne change pas.`) && removeEventRequest(r.id)}
                >
                  <Trash2 className="size-4" /> Supprimer
                </Button>
              </EventRequestCard>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

function PendingRequest({ request }: { request: EventRequest }) {
  const acceptEventRequest = useAppStore((s) => s.acceptEventRequest)
  const rejectEventRequest = useAppStore((s) => s.rejectEventRequest)
  const [open, setOpen] = useState<'accept' | 'refuse' | null>(null)
  const close = () => setOpen(null)

  return (
    <EventRequestCard request={request} meta={<RequestAuthor request={request} />}>
      <Button size="sm" aria-label={`Vérifier et accepter « ${request.title} »`} onClick={() => setOpen('accept')}>
        <Check className="size-4" /> Vérifier et accepter
      </Button>
      <Button size="sm" variant="secondary" aria-label={`Refuser « ${request.title} »`} onClick={() => setOpen('refuse')}>
        <X className="size-4" /> Refuser
      </Button>
      <Modal open={open === 'accept'} onClose={close} title={`Accepter « ${request.title} »`} size="lg">
        <EventForm
          initial={eventFromRequest(request)}
          submitLabel="Accepter et ajouter à l’agenda"
          onClose={close}
          onSubmit={(event, id) => acceptEventRequest(request.id, event, id)}
        />
      </Modal>
      <RefuseModal open={open === 'refuse'} title={request.title} onClose={close} onRefuse={(reason) => rejectEventRequest(request.id, reason)} />
    </EventRequestCard>
  )
}
