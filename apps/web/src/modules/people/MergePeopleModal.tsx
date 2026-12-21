import type { Person } from '@rassemble/shared'
import { useState } from 'react'
import { Modal } from '../../components/ui/Modal'
import { PeoplePicker } from '../../components/ui/PeoplePicker'
import { fullName } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { MergeForm } from './MergeForm'

/** Merges a duplicate into the open fiche: pick the other one, then compare. */
export function MergePeopleModal({ person, open, onClose }: { person: Person; open: boolean; onClose: () => void }) {
  const [otherId, setOtherId] = useState<string>()
  const other = useAppStore((s) => s.people.find((p) => p.id === otherId))

  const close = () => {
    setOtherId(undefined)
    onClose()
  }

  return (
    <Modal open={open} onClose={close} title={`Fusionner avec ${fullName(person)}`} size="lg">
      {other ? (
        <MergeForm key={other.id} kept={person} absorbed={other} onBack={() => setOtherId(undefined)} onDone={close} />
      ) : (
        <>
          <p className="mb-3 text-sm text-ink-soft">Choisissez la fiche en double. La fiche ouverte est gardée, l’autre sera supprimée après confirmation.</p>
          <PeoplePicker single includeInactive excludeIds={[person.id]} confirmLabel="Comparer" onCancel={close} onConfirm={([id]) => setOtherId(id)} />
        </>
      )}
    </Modal>
  )
}
