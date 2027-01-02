import type { ReactNode } from 'react'
import { cn } from '../../lib/format'
import { ChoiceBadge } from './ChoiceBadge'
import type { AssignmentStatus, MembershipStatus } from '@rassemble/shared'

type Tone = 'slate' | 'blue' | 'green' | 'amber' | 'red' | 'violet'

const tones: Record<Tone, string> = {
  slate: 'bg-slate-100 text-slate-700',
  blue: 'bg-blue-100 text-blue-800',
  green: 'bg-green-100 text-green-800',
  amber: 'bg-amber-100 text-amber-900',
  red: 'bg-red-100 text-red-800',
  violet: 'bg-violet-100 text-violet-800',
}

export function Badge({ tone = 'slate', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', tones[tone], className)}>
      {children}
    </span>
  )
}

/** Status of a fiche. Nothing for those who do not receive the statuses. */
export const MembershipBadge = ({ status }: { status: MembershipStatus }) => <ChoiceBadge list="statuses" id={status} className="px-2.5 shadow-clay-sm" />

export const ASSIGNMENT_LABEL: Record<AssignmentStatus, string> = {
  confirmed: 'Confirmé',
  pending: 'En attente',
  declined: 'Refusé',
}

const ASSIGNMENT_TONE: Record<AssignmentStatus, Tone> = {
  confirmed: 'green',
  pending: 'amber',
  declined: 'red',
}

export function AssignmentBadge({ status }: { status: AssignmentStatus }) {
  return <Badge tone={ASSIGNMENT_TONE[status]}>{ASSIGNMENT_LABEL[status]}</Badge>
}
