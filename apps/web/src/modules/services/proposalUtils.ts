import type { ProposedAssignment, ServicePreference } from '@rassemble/shared'
import { formatDateYear } from '../../lib/format'

/** Same limit as the API. */
export const MAX_PER_MONTH = 31

/** What the form holds; an empty number means no limit. */
export function toPreference(personId: string, maxPerMonth: string, serviceTypeIds: string[]): ServicePreference {
  return { personId, ...(maxPerMonth && { maxPerMonth: Number(maxPerMonth) }), serviceTypeIds }
}

/** Whatever the order of the types. No saved preference is the same as an empty one. */
export function samePreference(a: ServicePreference | undefined, b: ServicePreference) {
  const types = (p?: ServicePreference) => [...(p?.serviceTypeIds ?? [])].sort().join()
  return a?.maxPerMonth === b.maxPerMonth && types(a) === types(b)
}

/** Why this person is suggested: their last service, and how often they serve. */
export function historyLabel({ lastServedOn, servedCount }: Pick<ProposedAssignment, 'lastServedOn' | 'servedCount'>) {
  if (!lastServedOn) return 'Aucun service avant celui-ci'
  const last = `Dernier service avant celui-ci : ${formatDateYear(lastServedOn)}`
  return servedCount ? `${last} (${servedCount} en un an)` : last
}
