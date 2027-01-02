import type { Person } from '@rassemble/shared'
import { Users } from 'lucide-react'
import { useState } from 'react'
import { Avatar } from '../../components/ui/Avatar'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { byLastName, fullName } from '../../lib/format'
import { useContacts } from './useContacts'
import { WriteLink } from './WriteLink'

/** The members of my group, and the way to write to each of them. */
export function GroupMembersButton({ members }: { members: Person[] }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        <Users className="size-4" aria-hidden /> Voir les membres
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Membres du groupe (${members.length})`}>
        <Members members={members} />
      </Modal>
    </>
  )
}

function Members({ members }: { members: Person[] }) {
  const { contacts } = useContacts()
  return (
    <ul className="divide-y divide-line">
      {members.toSorted(byLastName).map((p) => (
        <li key={p.id} className="flex min-h-13 items-center gap-3 py-2">
          <Avatar person={p} size="sm" />
          <span className="min-w-0 flex-1 text-sm font-medium wrap-anywhere">{fullName(p)}</span>
          {contacts?.has(p.id) && <WriteLink person={p} />}
        </li>
      ))}
    </ul>
  )
}
