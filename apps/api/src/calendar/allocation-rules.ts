/** Répartition des inscrits : les règles pures. */

export const MAX_ALLOCATIONS = 5
export const MAX_SLOTS = 60

export interface SlotRoom {
  id: string
  /** Null: no limit. */
  capacity: number | null
}

export interface SignedUp {
  id: string
  seats: number
  householdId?: string
}

/**
 * Places those who are not placed yet. Never exceeds a number of places, never moves anyone.
 * A household stays together when it fits in one slot, next to its members already there first.
 * `signUps`: every confirmed one, in order of arrival; `placed`: where some already are. Returns the new places only.
 */
export function autoPlace(slots: SlotRoom[], signUps: SignedUp[], placed: ReadonlyMap<string, string>): Map<string, string> {
  const taken = new Map(slots.map((s) => [s.id, 0]))
  /** Household → slots where some of its members are. */
  const homes = new Map<string, Set<string>>()
  const settle = (signUp: SignedUp, slotId: string) => {
    taken.set(slotId, taken.get(slotId)! + signUp.seats)
    if (signUp.householdId) homes.set(signUp.householdId, (homes.get(signUp.householdId) ?? new Set()).add(slotId))
  }
  const groups = new Map<string, SignedUp[]>()
  for (const signUp of signUps) {
    const slotId = placed.get(signUp.id)
    if (slotId !== undefined) settle(signUp, slotId)
    else {
      const key = signUp.householdId ?? signUp.id
      groups.set(key, [...(groups.get(key) ?? []), signUp])
    }
  }

  /** Near the household, else the first limited slot with room, else the least filled of those without limit. */
  const choose = (seats: number, householdId?: string) => {
    const fits = slots.filter((s) => s.capacity == null || taken.get(s.id)! + seats <= s.capacity)
    const near = fits.find((s) => householdId && homes.get(householdId)?.has(s.id))
    const limited = fits.find((s) => s.capacity != null)
    return (near ?? limited ?? fits.toSorted((a, b) => taken.get(a.id)! - taken.get(b.id)!)[0])?.id
  }

  const result = new Map<string, string>()
  const put = (signUp: SignedUp, slotId: string) => {
    result.set(signUp.id, slotId)
    settle(signUp, slotId)
  }
  const seatsOf = (group: SignedUp[]) => group.reduce((sum, s) => sum + s.seats, 0)
  // The largest first: they are the hardest to fit. The sort is stable, so equal ones keep their order of arrival.
  for (const group of [...groups.values()].sort((a, b) => seatsOf(b) - seatsOf(a))) {
    const together = choose(seatsOf(group), group[0].householdId)
    for (const signUp of group.toSorted((a, b) => b.seats - a.seats)) {
      const slotId = together ?? choose(signUp.seats, signUp.householdId)
      if (slotId) put(signUp, slotId)
    }
  }
  return result
}
