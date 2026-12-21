import type { Group, GroupMeeting } from '@rassemble/shared'
import { CalendarPlus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useAppStore } from '../../store/useAppStore'
import { useAuthStore } from '../../store/useAuthStore'
import { MeetingFormModal } from './MeetingFormModal'
import { MeetingRow } from './MeetingRow'
import { splitMeetings } from './meetingUtils'

/** Upcoming meetings shown before "Voir toutes". */
const SHORT_LIST = 3

/** Dated meetings of a group, with answers. Its leader and admins also manage them. */
export function GroupMeetings({ group, className }: { group: Group; className?: string }) {
  const meetings = useAppStore((s) => s.groupMeetings)
  const me = useAppStore((s) => s.currentUserId)
  const isAdmin = useAuthStore((s) => s.session?.user.role === 'admin')
  const canManage = isAdmin || group.leaderId === me
  const [showAll, setShowAll] = useState(false)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<GroupMeeting>()

  const { upcoming, past } = useMemo(() => splitMeetings(meetings.filter((m) => m.groupId === group.id)), [meetings, group.id])
  const shown = showAll ? upcoming : upcoming.slice(0, SHORT_LIST)
  const row = (m: GroupMeeting) => <MeetingRow key={m.id} meeting={m} group={group} canManage={canManage} onEdit={() => setEditing(m)} />

  return (
    <Card className={className}>
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h2 className="font-semibold">Prochaines rencontres</h2>
        {canManage && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <CalendarPlus className="size-4" /> Ajouter
          </Button>
        )}
      </div>
      <ul className="divide-y divide-line">
        {shown.map(row)}
        {upcoming.length === 0 && <li className="px-5 py-6 text-center text-sm text-ink-soft">Aucune rencontre prévue.</li>}
      </ul>
      {upcoming.length > SHORT_LIST && (
        <button type="button" onClick={() => setShowAll(!showAll)} className="w-full border-t border-line px-5 py-3 text-sm font-semibold text-(--accent) hover:underline">
          {showAll ? 'Voir moins' : `Voir les ${upcoming.length} rencontres`}
        </button>
      )}
      {past.length > 0 && (
        <details className="border-t border-line">
          <summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-ink-soft hover:text-ink">Rencontres passées ({past.length})</summary>
          <ul className="divide-y divide-line border-t border-line">{past.map(row)}</ul>
        </details>
      )}
      <MeetingFormModal open={creating} onClose={() => setCreating(false)} group={group} />
      <MeetingFormModal open={!!editing} onClose={() => setEditing(undefined)} group={group} meeting={editing} />
    </Card>
  )
}
