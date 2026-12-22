import type { Group } from '@rassemble/shared'
import { useMemo } from 'react'
import { Avatar } from '../../components/ui/Avatar'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { formatRelative, fullName } from '../../lib/format'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { pendingRequests } from './groupUtils'
import { useCanManageGroup } from './useCanManageGroup'

/** Requests to answer, for the group's leader and admins. Nothing for the others, or when there is none. */
export function GroupRequests({ group, className }: { group: Group; className?: string }) {
  const all = useAppStore((s) => s.groupRequests)
  const review = useAppStore((s) => s.reviewJoinRequest)
  const canManage = useCanManageGroup(group)
  const peopleById = usePeopleById()
  const requests = useMemo(() => pendingRequests(all, group.id), [all, group.id])

  if (!canManage || requests.length === 0) return null

  return (
    <Card className={className}>
      <h2 className="border-b border-line px-5 py-4 font-semibold">
        Demandes pour rejoindre <span className="font-normal text-ink-soft">({requests.length})</span>
      </h2>
      <ul className="divide-y divide-line">
        {requests.map((r) => {
          const person = peopleById.get(r.personId)
          if (!person) return null
          const name = fullName(person)
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
              <Avatar person={person} size="sm" />
              <div className="min-w-0 flex-1 basis-48">
                <div className="text-sm font-medium">
                  {name} <span className="font-normal text-ink-soft">· {formatRelative(r.createdAt)}</span>
                </div>
                {r.message && <p className="mt-1 text-sm break-words whitespace-pre-line text-ink-soft">{r.message}</p>}
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" aria-label={`Refuser la demande de ${name}`} onClick={() => confirm(`Refuser la demande de ${name} ?`) && review(r, 'rejected')}>
                  Refuser
                </Button>
                <Button size="sm" aria-label={`Accepter la demande de ${name}`} onClick={() => review(r, 'accepted')}>
                  Accepter
                </Button>
              </div>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
