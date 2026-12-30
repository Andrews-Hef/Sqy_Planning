import type { Group, GroupMeeting } from '@rassemble/shared'
import { CalendarPlus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { HistoryPending } from '../../components/ui/HistoryPending'
import type { History } from '../../lib/useHistory'
import { useAppStore } from '../../store/useAppStore'
import { MeetingFormModal } from './MeetingFormModal'
import { MeetingRow } from './MeetingRow'
import { splitMeetings } from './meetingUtils'
import { useCanManageGroup } from './useCanManageGroup'

/** Upcoming meetings shown before "Voir toutes". */
const SHORT_LIST = 3

/** Dated meetings of a group, with answers. Its leader and admins also manage them. `history`: of the group, which brings the past ones. */
export function GroupMeetings({ group, history, className }: { group: Group; history: History; className?: string }) {
  const meetings = useAppStore((s) => s.groupMeetings)
  const canManage = useCanManageGroup(group)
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
          <Button size="sm" aria-label="Ajouter une rencontre" onClick={() => setCreating(true)}>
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
      {(!history.ready || past.length > 0) && (
        <details className="border-t border-line">
          <summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-ink-soft hover:text-ink">Rencontres passées{history.ready && ` (${past.length})`}</summary>
          {history.ready ? (
            <ul className="divide-y divide-line border-t border-line">{past.map(row)}</ul>
          ) : (
            <HistoryPending error={history.error} retry={history.retry} />
          )}
        </details>
      )}
      <MeetingFormModal open={creating} onClose={() => setCreating(false)} group={group} />
      <MeetingFormModal open={!!editing} onClose={() => setEditing(undefined)} group={group} meeting={editing} />
    </Card>
  )
}
