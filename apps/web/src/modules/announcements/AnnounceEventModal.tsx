import type { CalendarEvent } from '@rassemble/shared'
import { Modal } from '../../components/ui/Modal'
import { dayFormatter, todayIn } from '../../lib/churchTime'
import { formatPeriod, fullName } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { otherDaysToCome } from '../calendar/calendarUtils'
import { AnnouncementForm } from './AnnouncementForm'

/** Announces an event of the calendar: nothing of it to type again. */
export function AnnounceEventModal({ event, onClose }: { event: CalendarEvent; onClose: () => void }) {
  const addAnnouncement = useAppStore((s) => s.addAnnouncement)
  const me = useAppStore((s) => s.people.find((p) => p.id === s.currentUserId))
  const timeZone = useAppStore((s) => s.timeZone)
  const events = useAppStore((s) => s.events)
  const last = otherDaysToCome(event, events).at(-1)
  const period = last && `${formatPeriod(event.start, last.start).replace(/^d/, 'D')}.`
  return (
    <Modal open onClose={onClose} title="Annoncer l’événement" size="lg">
      <AnnouncementForm
        initial={{
          kind: event.category === 'priere' ? 'priere' : 'information',
          eventId: event.id,
          title: event.title,
          body: [period, event.description].filter(Boolean).join('\n'),
          startDate: todayIn(timeZone),
          endDate: dayFormatter(timeZone)((last ?? event).start),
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
