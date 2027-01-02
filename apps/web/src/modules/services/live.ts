import type { Plan, PlanItem } from '@rassemble/shared'
import { todayIn, wallClock } from '../../lib/churchTime'
import { itemOffsets } from './planUtils'

const MINUTE_MS = 60_000

export const isLiveDay = (plan: Plan, timeZone: string, now: number) => wallClock(plan.date, timeZone).date === todayIn(timeZone, new Date(now))

export type LiveStatus = 'otherDay' | 'idle' | 'running' | 'ended'

export function liveStatus(plan: Plan, timeZone: string, now: number): LiveStatus {
  if (!isLiveDay(plan, timeZone, now)) return 'otherDay'
  if (!plan.live) return 'idle'
  return plan.live.endedAt ? 'ended' : 'running'
}

/** The moment under way and those around it. Section titles are passed over, as in the API. */
export function liveMoments(plan: Plan): { current?: PlanItem; previous?: PlanItem; next?: PlanItem } {
  const at = plan.items.findIndex((it) => it.id === plan.live?.itemId)
  if (at < 0) return {}
  const moment = (it: PlanItem) => it.kind !== 'header'
  return { current: plan.items[at], previous: plan.items.slice(0, at).findLast(moment), next: plan.items.slice(at + 1).find(moment) }
}

/**
 * How late the service runs (negative: early): how late the current moment started or, once it
 * lasts longer than planned, how long past its planned end it is. Undefined without a current moment.
 */
export function delayMs(plan: Plan, now: number): number | undefined {
  const at = plan.items.findIndex((it) => it.id === plan.live?.itemId)
  if (at < 0 || !plan.live) return undefined
  const plannedStart = Date.parse(plan.date) + itemOffsets(plan)[at] * MINUTE_MS
  const plannedEnd = plannedStart + plan.items[at].durationMin * MINUTE_MS
  return Math.max(Date.parse(plan.live.itemStartedAt) - plannedStart, now - plannedEnd)
}

export function delayLabel(ms: number) {
  const minutes = Math.floor(Math.abs(ms) / MINUTE_MS)
  if (!minutes) return 'À l’heure'
  return `${minutes} min ${ms > 0 ? 'de retard' : 'd’avance'}`
}

/** 3:05, or 1:02:05 beyond an hour. */
export function elapsedLabel(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const two = (n: number) => String(n).padStart(2, '0')
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor(total / 60) % 60
  return `${hours ? `${hours}:${two(minutes)}` : minutes}:${two(total % 60)}`
}
