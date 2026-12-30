import { useState } from 'react'
import { Button } from '../components/ui/Button'
import { Card, EmptyCard } from '../components/ui/Card'
import { HistoryPending } from '../components/ui/HistoryPending'
import { useHistory } from '../lib/useHistory'
import { AnnouncementCard } from '../modules/announcements/AnnouncementCard'
import { announcementsByPhase } from '../modules/announcements/announcementUtils'
import { useAppStore } from '../store/useAppStore'

const AT_ONCE = 10

/** Announcements that are over, the latest first: only read once someone asks for them. */
export function PastAnnouncements({ today }: { today: string }) {
  const history = useHistory('announcements')
  const announcements = useAppStore((s) => s.announcements)
  const [shown, setShown] = useState(AT_ONCE)
  if (!history.ready) {
    return (
      <Card>
        <HistoryPending error={history.error} retry={history.retry} />
      </Card>
    )
  }
  const { past } = announcementsByPhase(announcements, today)
  if (past.length === 0) return <EmptyCard>Aucune annonce passée.</EmptyCard>
  return (
    <div className="space-y-3">
      {past.slice(0, shown).map((a) => (
        <AnnouncementCard key={a.id} announcement={a} />
      ))}
      {past.length > shown && (
        <Button variant="secondary" size="sm" onClick={() => setShown((n) => n + AT_ONCE)}>
          En afficher plus
        </Button>
      )}
    </div>
  )
}
