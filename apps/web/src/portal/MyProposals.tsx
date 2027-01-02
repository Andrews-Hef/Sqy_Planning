import type { Announcement } from '@rassemble/shared'
import { Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../components/ui/Button'
import { Modal } from '../components/ui/Modal'
import { formatRelative } from '../lib/format'
import { AnnouncementCard } from '../modules/announcements/AnnouncementCard'
import { EditAnnouncementForm } from '../modules/announcements/AnnouncementForm'
import { EventRequestCard } from '../modules/calendar/EventRequestCard'
import { splitRequests } from '../modules/calendar/eventRequestUtils'
import { useAppStore } from '../store/useAppStore'

/** What I asked to announce or to add to the calendar, and what became of it. Nothing without any. */
export function MyProposals() {
  const me = useAppStore((s) => s.currentUserId)
  const announcements = useAppStore((s) => s.announcements)
  const requests = useAppStore((s) => s.eventRequests)
  const removeEventRequest = useAppStore((s) => s.removeEventRequest)
  // An admin's store also holds everyone else's.
  const texts = announcements.filter((a) => a.authorId === me).sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  const { pending, reviewed } = splitRequests(requests.filter((r) => r.authorId === me))
  if (texts.length + pending.length + reviewed.length === 0) return null

  return (
    <section>
      <h2 className="mb-3 font-semibold">Mes propositions</h2>
      <div className="space-y-3">
        {pending.map((r) => (
          <EventRequestCard key={r.id} request={r} meta={r.createdAt && `Envoyée ${formatRelative(r.createdAt)}`}>
            <Button size="sm" variant="danger" aria-label={`Retirer « ${r.title} »`} onClick={() => confirm(`Retirer votre demande « ${r.title} » ?`) && removeEventRequest(r.id)}>
              <Trash2 className="size-4" /> Retirer
            </Button>
          </EventRequestCard>
        ))}
        {texts.map((a) => (
          <MyRequest key={a.id} announcement={a} />
        ))}
        {reviewed.map((r) => (
          <EventRequestCard key={r.id} request={r} />
        ))}
      </div>
    </section>
  )
}

function MyRequest({ announcement: a }: { announcement: Announcement }) {
  const removeAnnouncement = useAppStore((s) => s.removeAnnouncement)
  const [editing, setEditing] = useState(false)
  const pending = a.status === 'pending'

  return (
    <AnnouncementCard announcement={a} showStatus showChannels meta={a.createdAt && <span>Envoyée {formatRelative(a.createdAt)}</span>}>
      {pending ? (
        <>
          <Button size="sm" variant="secondary" aria-label={`Modifier « ${a.title} »`} onClick={() => setEditing(true)}>
            <Pencil className="size-4" /> Modifier
          </Button>
          <Button size="sm" variant="danger" aria-label={`Retirer « ${a.title} »`} onClick={() => confirm(`Retirer votre demande « ${a.title} » ?`) && removeAnnouncement(a.id)}>
            <Trash2 className="size-4" /> Retirer
          </Button>
          <span className="text-xs text-ink-soft">Modifiable tant qu’elle n’est pas traitée.</span>
        </>
      ) : (
        <span className="text-xs text-ink-soft">Demande traitée : elle ne peut plus être modifiée.</span>
      )}
      <Modal open={editing} onClose={() => setEditing(false)} title="Modifier ma demande" size="lg">
        <EditAnnouncementForm announcement={a} member onDone={() => setEditing(false)} />
      </Modal>
    </AnnouncementCard>
  )
}
