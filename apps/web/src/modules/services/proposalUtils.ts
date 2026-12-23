import type { DayMoment, Plan, ProposedAssignment, ServicePreference } from '@rassemble/shared'
import { dayFormatter } from '../../lib/churchTime'
import { formatDateYear } from '../../lib/format'
import { countsAsService } from './planUtils'

/** Same limit as the API. */
export const MAX_PER_MONTH = 31

/** Same limits as the API, which works out the moment of each plan (dayMoment). */
export const MOMENTS: { id: DayMoment; name: string }[] = [
  { id: 'morning', name: 'Matin (avant 12 h)' },
  { id: 'afternoon', name: 'Après-midi (de 12 h à 18 h)' },
  { id: 'evening', name: 'Soir (à partir de 18 h)' },
]

/** What the form holds; an empty number means no limit. */
export function toPreference(personId: string, maxPerMonth: string, serviceTypeIds: string[], moments: DayMoment[] = [], withHousehold = false): ServicePreference {
  return { personId, ...(maxPerMonth && { maxPerMonth: Number(maxPerMonth) }), serviceTypeIds, moments, withHousehold }
}

/** Whatever the order of the types and moments. No saved preference is the same as an empty one. */
export function samePreference(a: ServicePreference | undefined, b: ServicePreference) {
  const same = (x: string[] = [], y: string[]) => [...x].sort().join() === [...y].sort().join()
  return a?.maxPerMonth === b.maxPerMonth && same(a?.serviceTypeIds, b.serviceTypeIds) && same(a?.moments, b.moments) && (a?.withHousehold ?? false) === b.withHousehold
}

/** Why this person is suggested: their last service, and how often they serve. */
export function historyLabel({ lastServedOn, servedCount }: Pick<ProposedAssignment, 'lastServedOn' | 'servedCount'>) {
  if (!lastServedOn) return 'Aucun service avant celui-ci'
  const last = `Dernier service avant celui-ci : ${formatDateYear(lastServedOn)}`
  return servedCount ? `${last} (${servedCount} en un an)` : last
}

export const PREFERS_OTHERS = 'Préfère servir à d’autres célébrations'
export const PREFERS_OTHER_MOMENTS = 'Préfère servir à un autre moment de la journée'

/** Why someone who prefers to serve with their household is suggested before others. */
export const WITH_HOUSEHOLD: Record<NonNullable<ProposedAssignment['withHousehold']>, string> = {
  serving: 'Préfère servir en famille : une personne de son foyer est déjà prévue ce jour-là',
  suggested: 'Préfère servir en famille : une personne de son foyer est aussi proposée',
}

/**
 * How many times each person serves on the other plans of the plan's calendar month, refusals left
 * out. Same rule as the API (services/proposal.ts), in the church's time zone.
 */
export function servicesThatMonth(plan: Plan, plans: Plan[], timeZone: string): Map<string, number> {
  const day = dayFormatter(timeZone)
  const month = (p: Plan) => day(p.date).slice(0, 7)
  const counts = new Map<string, number>()
  for (const p of plans) {
    if (p.id === plan.id || month(p) !== month(plan)) continue
    for (const a of p.assignments) if (countsAsService(a.status)) counts.set(a.personId, (counts.get(a.personId) ?? 0) + 1)
  }
  return counts
}

/** What goes against someone's wishes if they serve on this plan; an admin may still schedule them. */
export function unmetWishes(preference: ServicePreference | undefined, plan: Plan, servicesInMonth: number): string[] {
  if (!preference) return []
  const { maxPerMonth, serviceTypeIds, moments } = preference
  return [
    ...(maxPerMonth !== undefined && servicesInMonth >= maxPerMonth ? [`A atteint son nombre de services souhaité pour ce mois (${maxPerMonth})`] : []),
    ...(serviceTypeIds.length > 0 && !serviceTypeIds.includes(plan.serviceTypeId) ? [PREFERS_OTHERS] : []),
    ...(moments.length > 0 && !moments.includes(plan.moment) ? [PREFERS_OTHER_MOMENTS] : []),
  ]
}
