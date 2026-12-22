import type { Plan, PlanItem } from '@rassemble/shared'

/** A plan where a song is scheduled, and how many of its items are that song. */
export type Usage = { plan: Plan; count: number }

/**
 * Plans grouped by the key of their items, most recent first. A plan appears once per key,
 * whatever the number of items; items without a key are left out.
 */
export function usageBy(plans: Plan[], keyOf: (item: PlanItem) => string | undefined): Map<string, Usage[]> {
  const byKey = new Map<string, Usage[]>()
  for (const plan of plans) {
    const counts = new Map<string, number>()
    for (const it of plan.items) {
      const key = keyOf(it)
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    for (const [key, count] of counts) byKey.set(key, [...(byKey.get(key) ?? []), { plan, count }])
  }
  for (const list of byKey.values()) list.sort((a, b) => b.plan.date.localeCompare(a.plan.date))
  return byKey
}

/** Usage of each song of the library, by song id. */
export const songUsage = (plans: Plan[]) => usageBy(plans, (it) => it.songId)
