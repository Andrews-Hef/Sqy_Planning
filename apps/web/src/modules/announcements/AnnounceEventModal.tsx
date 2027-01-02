import type { CalendarEvent } from '@rassemble/shared'
import { Modal } from '../../components/ui/Modal'
import { dayFormatter, todayIn } from '../../lib/churchTime'
import { fullName } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { AnnouncementForm } from './AnnouncementForm'

/** Announces an event of the calendar: nothing of it to type again. */
export function AnnounceEventModal({ event, onClose }: { event: CalendarEvent; onClose: () => void }) {
  const addAnnouncement = useAppStore((s) => s.addAnnouncement)
  const me = useAppStore((s) => s.people.find((p) => p.id === s.currentUserId))
  const timeZone = useAppStore((s) => s.timeZone)
  return (
    <Modal open onClose={onClose} title="Annoncer l’événement" size="lg">
      <AnnouncementForm
        initial={{
          kind: event.category === 'priere' ? 'priere' : 'information',
          eventId: event.id,
          title: event.title,
          body: event.description ?? '',
          startDate: todayIn(timeZone),
          endDate: dayFormatter(timeZone)(event.start),
          contact: me ? fullName(me) : '',
          channels: ['portail'],
        }}
        submitLabel="Publier l’annonce"
        onCancel={onClose}
        onSubmit={async (input, id) => {
          await addAnnouncement(input, id)
          onClose()
        }}
      />
    </Modal>
  )
}
