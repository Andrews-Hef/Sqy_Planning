import { CalendarPlus, Megaphone, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Modal } from '../components/ui/Modal'
import { AnnouncementForm } from '../modules/announcements/AnnouncementForm'
import { REQUEST_LIMITS } from '../modules/calendar/eventRequestUtils'
import { useAppStore } from '../store/useAppStore'
import { EventRequestForm } from './EventRequestForm'

/** A member proposes an event or a text. One question first, so that nobody has to know which form is which. */
export function ProposeModal({ onClose, onSent }: { onClose: () => void; onSent: () => void }) {
  const [kind, setKind] = useState<'event' | 'text'>()
  const proposeAnnouncement = useAppStore((s) => s.proposeAnnouncement)
  const waiting = useAppStore((s) => s.eventRequests.filter((r) => r.authorId === s.currentUserId && r.status === 'pending').length)
  const full = waiting >= REQUEST_LIMITS.pending

  return (
    <Modal open onClose={onClose} size="lg" title={kind === 'event' ? 'Proposer un événement' : kind === 'text' ? 'Proposer une information ou une prière' : 'Que voulez-vous proposer ?'}>
      {kind === undefined && (
        <div className="space-y-3">
          <Choice
            icon={CalendarPlus}
            title="Un événement"
            hint={full ? `Vous avez ${REQUEST_LIMITS.pending} demandes en attente : attendez une réponse ou retirez-en une.` : 'Il a une date. Une fois accepté, il entre dans l’agenda.'}
            disabled={full}
            onClick={() => setKind('event')}
          />
          <Choice icon={Megaphone} title="Une information ou un sujet de prière" hint="Un message, une demande, des personnes pour qui prier." onClick={() => setKind('text')} />
          <p className="text-sm text-ink-soft">Les responsables relisent votre proposition avant de la publier.</p>
        </div>
      )}
      {kind === 'event' && <EventRequestForm onSent={onSent} onCancel={onClose} />}
      {kind === 'text' && (
        <AnnouncementForm
          member
          initial={{ channels: ['portail'] }}
          submitLabel="Envoyer la demande"
          onCancel={onClose}
          onSubmit={async (input, id) => {
            await proposeAnnouncement(input, id)
            onSent()
          }}
        />
      )}
    </Modal>
  )
}

function Choice({ icon: Icon, title, hint, disabled, onClick }: { icon: LucideIcon; title: string; hint: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-2xl border border-line p-4 text-left transition not-disabled:hover:border-(--accent) not-disabled:hover:bg-(--accent)/5 focus-visible:outline-2 focus-visible:outline-(--accent) disabled:opacity-60"
    >
      <Icon className="size-5 shrink-0 text-(--accent)" aria-hidden />
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-ink-soft">{hint}</span>
      </span>
    </button>
  )
}
