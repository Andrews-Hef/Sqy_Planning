/** Parcours de suivi : règles pures. La lecture et l'écriture en base sont dans pathways.controller.ts. */
import type { PathwayStep } from '@rassemble/shared'
import type { Prisma } from '../generated/prisma/client'
import { nameKey } from '../people/custom-fields'

export const STEPS_MAX = 20
export const NAME_MAX = 60
export const DAYS_MAX = 365

/** Order of /bootstrap and /history. */
export const FOLLOW_UPS_ORDER = [{ enteredAt: 'asc' }, { id: 'asc' }] satisfies Prisma.PathwayFollowUpOrderByWithRelationInput[]

/** Why these steps cannot be saved, or null. */
export function stepsRefusal(steps: { id?: string; name: string }[]): string | null {
  const names = new Set<string>()
  for (const { name } of steps) {
    if (names.has(nameKey(name))) return `L’étape « ${name} » figure deux fois dans le parcours.`
    names.add(nameKey(name))
  }
  const ids = steps.flatMap((s) => s.id ?? [])
  return new Set(ids).size < ids.length ? 'La liste des étapes contient un doublon.' : null
}

/** A step taken away, and where the people in it go. */
export interface RemovedStep {
  stepId: string
  toStepId?: string
}

/** True when the screen that sent this list was not up to date: a step would disappear without anyone having said so. */
export const isOutdated = (current: PathwayStep[], next: { id?: string }[], removed: RemovedStep[]) => {
  const said = new Set([...next.map((s) => s.id), ...removed.map((r) => r.stepId)])
  return current.some((s) => !said.has(s.id))
}

const people = (n: number) => (n > 1 ? `${n} personnes` : '1 personne')

/** Why these steps cannot be removed, or null. `uses`: how many people are in each step now. */
export function removalRefusal(current: PathwayStep[], next: { id?: string }[], removed: RemovedStep[], uses: ReadonlyMap<string, number>): string | null {
  const staying = new Set(next.map((s) => s.id))
  if (removed.some((r) => staying.has(r.stepId))) return 'Une étape ne peut pas être à la fois gardée et retirée.'
  if (removed.some((r) => r.toStepId && !staying.has(r.toStepId))) return 'Choisissez, pour déplacer les personnes, une étape qui reste dans le parcours.'
  const stuck = current.flatMap((s) => {
    const n = uses.get(s.id)
    return n && removed.some((r) => r.stepId === s.id && !r.toStepId) ? [`« ${s.name} » (${people(n)})`] : []
  })
  return stuck.length ? `Étape occupée : ${stuck.join(', ')}. Choisissez dans quelle étape déplacer ces personnes, ou gardez l’étape.` : null
}

export const occupiedRefusal = (n: number) => `${people(n)} ${n > 1 ? 'suivent' : 'suit'} encore ce parcours. Terminez ou arrêtez ${n > 1 ? 'leur suivi' : 'son suivi'} avant de le supprimer.`

export const historyLossText = (n: number) => `Supprimer ce parcours efface aussi l’historique de ${n > 1 ? `${n} suivis finis` : '1 suivi fini'}.`
