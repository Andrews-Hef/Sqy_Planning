import type { Group } from '@rassemble/shared'
import { UserPlus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { PeoplePicker } from '../../components/ui/PeoplePicker'
import { useAppStore } from '../../store/useAppStore'

/** Adds people directly: admins in any group, the leader in a confidential one. */
export function AddMembersButton({ group }: { group: Group }) {
  const addGroupMembers = useAppStore((s) => s.addGroupMembers)
  const [adding, setAdding] = useState(false)
  const close = () => setAdding(false)

  return (
    <>
      <Button size="sm" aria-label="Ajouter des membres" onClick={() => setAdding(true)}>
        <UserPlus className="size-4" /> Ajouter
      </Button>
      <Modal open={adding} onClose={close} title={`Ajouter au groupe « ${group.name} »`}>
        <PeoplePicker
          excludeIds={group.memberIds}
          onCancel={close}
          onConfirm={(ids) => {
            addGroupMembers(group.id, ids)
            close()
          }}
        />
      </Modal>
    </>
  )
}
