/** Pathways: what the screens show and send. The API checks every rule again. */
import type { Pathway, PathwayFollowUp, PathwayStep } from '@rassemble/shared'
import type { PathwayInput, PathwayUpdate } from '../../../lib/api'
import { addDays, dayFormatter } from '../../../lib/churchTime'
import { normalize, plural } from '../../../lib/format'

/** Same limits as the API. */
export const LIMITS = { name: 60, steps: 20, days: 365 }

export const OUTCOME_LABEL = { completed: 'Terminé', stopped: 'Arrêté' }

const stepOf = (f: PathwayFollowUp, pathway: Pathway) => pathway.steps.find((s) => s.id === f.stepId)

/** Last day (YYYY-MM-DD, at the church) to leave the step on time; undefined without a delay, or once over. */
export function dueDay(f: PathwayFollowUp, pathway: Pathway, timeZone: string): string | undefined {
  const days = f.outcome ? undefined : stepOf(f, pathway)?.days
  return days ? addDays(dayFormatter(timeZone)(f.enteredAt), days) : undefined
}

/** Late from the day after, as for a task. */
export function isLate(f: PathwayFollowUp, pathway: Pathway, today: string, timeZone: string) {
  const due = dueDay(f, pathway, timeZone)
  return !!due && due < today
}

/** The step before and the one after; undefined at each end. */
export function around(f: PathwayFollowUp, { steps }: Pathway): { previous?: PathwayStep; next?: PathwayStep } {
  const i = steps.findIndex((s) => s.id === f.stepId)
  return i < 0 ? {} : { previous: steps[i - 1], next: steps[i + 1] }
}

const byEntry = (a: PathwayFollowUp, b: PathwayFollowUp) => a.enteredAt.localeCompare(b.enteredAt)

/** Going on, there for the longest first. */
export const going = (followUps: PathwayFollowUp[]) => followUps.filter((f) => !f.outcome).sort(byEntry)

/** Over, the latest first. */
export const over = (followUps: PathwayFollowUp[]) => followUps.filter((f) => f.outcome).sort((a, b) => (b.endedAt ?? '').localeCompare(a.endedAt ?? ''))

// ── Editing ──

/** `days` as typed. A new step already has its id: the people of a removed one can be moved to it. */
export interface StepDraft {
  id: string
  name: string
  days: string
}

export const newStep = (): StepDraft => ({ id: crypto.randomUUID(), name: '', days: '' })

export const toStepDrafts = (pathway?: Pathway): StepDraft[] => pathway?.steps.map((s) => ({ id: s.id, name: s.name, days: s.days ? String(s.days) : '' })) ?? [newStep()]

/** The steps taken away since the form was opened, with the number of people in each now. */
export const removedSteps = (pathway: Pathway | undefined, steps: StepDraft[], followUps: PathwayFollowUp[]) =>
  (pathway?.steps ?? []).filter((s) => !steps.some((x) => x.id === s.id)).map((step) => ({ step, people: followUps.filter((f) => !f.outcome && f.stepId === step.id).length }))

/** Where the people of each removed step go: a step that has been removed as well does not count. */
export type Targets = Record<string, string | undefined>
export const targetOf = (targets: Targets, stepId: string, steps: StepDraft[]) => steps.find((s) => s.id === targets[stepId])?.id

/** Why the pathway cannot be saved, or an empty text. */
export function draftError(name: string, steps: StepDraft[], removed: ReturnType<typeof removedSteps>, targets: Targets): string {
  if (!name.trim()) return 'Le nom du parcours est obligatoire.'
  if (!steps.length) return 'Ajoutez au moins une étape.'
  const names = steps.map((s) => normalize(s.name.trim()))
  for (const [i, s] of steps.entries()) {
    const days = Number(s.days)
    if (!names[i]) return `Étape ${i + 1} : écrivez son nom ou retirez-la.`
    if (names.indexOf(names[i]) < i) return `L’étape « ${s.name.trim()} » figure deux fois dans le parcours.`
    if (s.days && !(Number.isInteger(days) && days >= 1 && days <= LIMITS.days)) return `Étape ${i + 1} : le délai est un nombre de jours, de 1 à ${LIMITS.days}.`
  }
  const stuck = removed.find((r) => r.people && !targetOf(targets, r.step.id, steps))
  return stuck ? `Choisissez dans quelle étape déplacer ${plural(stuck.people, 'personne')} de « ${stuck.step.name} ».` : ''
}

export const toInput = (name: string, steps: StepDraft[]): PathwayInput => ({
  name: name.trim(),
  steps: steps.map((s) => ({ id: s.id, name: s.name.trim(), ...(s.days && { days: Number(s.days) }) })),
})

/** Every step taken away, and where the people in it go. Sent with the steps that stay. */
export const toRemoved = (removed: ReturnType<typeof removedSteps>, targets: Targets, steps: StepDraft[]): PathwayUpdate['removedSteps'] =>
  removed.map(({ step }) => ({ stepId: step.id, toStepId: targetOf(targets, step.id, steps) }))
