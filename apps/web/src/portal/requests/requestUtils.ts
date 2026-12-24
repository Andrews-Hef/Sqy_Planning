import type { AssignedPart, DepartmentPart, RequestCircuit, RequestDecision, RequestDesk, RequestStep, RequestSubmission } from '@rassemble/shared'
import { exceedsRequestSize } from '../../lib/requestSize'
import { addDays } from '../../lib/churchTime'

export const TITLE_LIMIT = 120
export const TEXT_LIMIT = 2000

interface DraftPart {
  departmentId: string
  included: boolean
  answers: string[]
}

/** Keep the questions and revision the member actually read, even when the catalogue reloads. */
export interface RequestDraft {
  circuit: RequestCircuit
  revision: number
  title: string
  eventDate: string
  parts: DraftPart[]
}

export function availableCircuits(desk: RequestDesk, departmentId = '') {
  return desk.circuits.filter((c) => c.enabled && (!departmentId || c.steps.some((step) => step.departmentId === departmentId)))
}

export function newDraft(circuit: RequestCircuit, revision: number, departmentId = ''): RequestDraft {
  return {
    circuit,
    revision,
    title: '',
    eventDate: '',
    parts: circuit.steps.map((step) => ({
      departmentId: step.departmentId,
      included: !step.optional || step.departmentId === departmentId,
      answers: step.questions.map(() => ''),
    })),
  }
}

/** Reuse answers only for identical questions of the same department, without silently sending to new optional destinations. */
export function refreshDraft(draft: RequestDraft, circuit: RequestCircuit, revision: number): RequestDraft {
  return {
    ...draft,
    revision,
    circuit,
    parts: circuit.steps.map((step) => {
      const previous = draft.parts.find((part) => part.departmentId === step.departmentId)
      const oldStep = draft.circuit.steps.find((old) => old.departmentId === step.departmentId)
      return {
        departmentId: step.departmentId,
        included: !step.optional || (previous?.included ?? false),
        answers: step.questions.map((question, i) => oldStep?.questions[i] === question ? previous?.answers[i] ?? '' : ''),
      }
    }),
  }
}

export function selectedParts(draft: RequestDraft) {
  return draft.parts.filter((part) => part.included)
}

export function selectedPrerequisites(step: RequestStep, draft: RequestDraft) {
  return step.requires.filter((id) => draft.parts.some((part) => part.departmentId === id && part.included))
}

export function missingRecipients(draft: RequestDraft, desk: RequestDesk) {
  return selectedParts(draft).filter((part) => !desk.departments.find((d) => d.id === part.departmentId)?.recipients.length)
}

export function draftProblem(draft: RequestDraft, desk: RequestDesk): string | undefined {
  if (draft.revision !== desk.revision || !availableCircuits(desk).some((c) => c.id === draft.circuit.id)) return 'Le catalogue a changé. Actualisez votre demande avant de continuer.'
  if (!draft.title.trim()) return 'Renseignez un titre pour votre demande.'
  if (!selectedParts(draft).length) return 'Choisissez au moins un département.'
  if (exceedsRequestSize(submission(draft, '0'.repeat(36)))) return 'La demande dépasse 100 Kio. Raccourcissez vos réponses avant de continuer.'
  if (missingRecipients(draft, desk).length) return 'Chaque volet sélectionné doit avoir au moins un destinataire disponible.'
}

export function submission(draft: RequestDraft, id: string): RequestSubmission {
  return {
    id,
    revision: draft.revision,
    circuitId: draft.circuit.id,
    title: draft.title.trim(),
    eventDate: draft.eventDate || undefined,
    parts: selectedParts(draft).map(({ departmentId, answers }) => ({ departmentId, answers: answers.map((answer) => answer.trim()) })),
  }
}

export type DecisionAction = RequestDecision['action']
export type PartRole = 'author' | 'recipient'

export function decisionActions(part: DepartmentPart, role: PartRole): DecisionAction[] {
  if (role === 'author') return !part.unassigned && part.state === 'clarify' ? ['reply'] : []
  if (part.state === 'clarify') return ['reject']
  if (part.state !== 'pending') return []
  return part.blocked ? ['clarify', 'reject'] : ['accept', 'clarify', 'reject']
}

export type InboxFilter = 'todo' | 'waiting' | 'done'

export function inboxGroup(part: DepartmentPart): InboxFilter {
  if (part.state === 'pending') return part.blocked ? 'waiting' : 'todo'
  if (part.state === 'clarify') return 'waiting'
  return 'done'
}

export function agendaParts(inbox: AssignedPart[], monday: string) {
  const sunday = addDays(monday, 6)
  return inbox.filter((part) => part.state === 'accepted' && part.eventDate && part.eventDate >= monday && part.eventDate <= sunday)
    .sort((a, b) => a.eventDate!.localeCompare(b.eventDate!) || a.title.localeCompare(b.title, 'fr'))
}

export const byNewest = <T extends { createdAt: string }>(a: T, b: T) => b.createdAt.localeCompare(a.createdAt)
