/** Pure rules of following an order of service live: which moment comes next. Section titles are not moments. */

/** In the order of the day. */
type Item = { id: string; kind: string }

export const firstMoment = (items: Item[]) => items.find((it) => it.kind !== 'header')?.id

/** The moment before (-1) or after (1) this item, which may itself have become a title. */
export function neighbour(items: Item[], id: string, direction: -1 | 1): string | undefined {
  const at = items.findIndex((it) => it.id === id)
  if (at < 0) return undefined
  for (let i = at + direction; i >= 0 && i < items.length; i += direction) if (items[i].kind !== 'header') return items[i].id
  return undefined
}

/** When the moment under way is removed: the one that followed it, else the one before it. */
export const replacement = (items: Item[], removed: string) => neighbour(items, removed, 1) ?? neighbour(items, removed, -1) ?? null

/** Nothing of a previous day: for a plan moved to another date. */
export const NOT_LIVE = { liveItemId: null, liveStartedAt: null, liveItemStartedAt: null, liveEndedAt: null, liveLeftStartedAt: null }
