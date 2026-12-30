import type { Plan } from '@rassemble/shared'
import { WandSparkles } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { hasStarted } from './planUtils'
import { ProposalForm } from './ProposalForm'

/** Admin: asks for volunteers for the empty positions of an upcoming plan. */
export function ProposalButton({ plan }: { plan: Plan }) {
  const [open, setOpen] = useState(false)
  if (hasStarted(plan)) return null

  const close = () => setOpen(false)
  return (
    <div className="md:col-span-2">
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <WandSparkles aria-hidden className="size-4" /> Proposer des bénévoles
      </Button>
      <Modal open={open} onClose={close} title="Bénévoles proposés" size="lg">
        <ProposalForm planId={plan.id} onDone={close} />
      </Modal>
    </div>
  )
}
