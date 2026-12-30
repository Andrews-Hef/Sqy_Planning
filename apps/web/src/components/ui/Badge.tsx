import type { ReactNode } from 'react'
import { cn } from '../../lib/format'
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

export const ALL_STATUSES: MembershipStatus[] = ['membre', 'participant', 'visiteur', 'inactif']

export const MEMBERSHIP_LABEL: Record<MembershipStatus, string> = {
  membre: 'Membre',
  participant: 'Participant régulier',
  visiteur: 'Visiteur',
  inactif: 'Inactif',
}

const MEMBERSHIP_TONE: Record<MembershipStatus, Tone> = {
  membre: 'blue',
  participant: 'violet',
  visiteur: 'amber',
  inactif: 'slate',
}

export function MembershipBadge({ status }: { status: MembershipStatus }) {
  return <Badge className="shadow-clay-sm" tone={MEMBERSHIP_TONE[status]}>{MEMBERSHIP_LABEL[status]}</Badge>
}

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
