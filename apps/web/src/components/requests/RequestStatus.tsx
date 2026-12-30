import type { RequestStatus, ReviewedRequest } from '@rassemble/shared'
import { Badge } from '../ui/Badge'

const LABEL: Record<RequestStatus, string> = { pending: 'Reçue', accepted: 'Acceptée', rejected: 'Refusée' }
const TONE = { pending: 'amber', accepted: 'green', rejected: 'red' } as const

export function RequestStatusBadge({ status }: { status: RequestStatus }) {
  return <Badge tone={TONE[status]}>{LABEL[status]}</Badge>
}

/** Why a request was refused; nothing in the other cases. */
export function RejectionReason({ request }: { request: ReviewedRequest }) {
  if (request.status !== 'rejected' || !request.rejectionReason) return null
  return (
    <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 break-words">
      <span className="font-semibold">Motif du refus :</span> {request.rejectionReason}
    </p>
  )
}
