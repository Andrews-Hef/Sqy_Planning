import type { Group } from '@rassemble/shared'
import { Badge } from '../../components/ui/Badge'
import { plural } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { GROUP_ACCESS } from './groupMeta'
import { pendingRequests } from './groupUtils'
import { useCanManageGroup } from './useCanManageGroup'

/** How to enter the group when it isn't open, and the requests waiting for an answer. */
export function GroupBadges({ group }: { group: Group }) {
  const canManage = useCanManageGroup(group)
  const waiting = useAppStore((s) => pendingRequests(s.groupRequests, group.id).length)
  return (
    <>
      {group.access !== 'open' && <Badge>{GROUP_ACCESS[group.access].label}</Badge>}
      {canManage && waiting > 0 && (
        <Badge tone="amber">
          {plural(waiting, 'demande')}
        </Badge>
      )}
    </>
  )
}
