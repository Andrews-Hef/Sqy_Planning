import type { Allocation, AllocationSlot, Person, Registration } from '@rassemble/shared'
import { byLastName, plural } from '../../lib/format'

export interface FilledSlot {
  slot: AllocationSlot
  rows: Registration[]
  seats: number
}

export const seatsOf = (rows: Registration[]) => rows.reduce((sum, r) => sum + r.seats, 0)

/** The confirmed sign-ups of the event, by slot, and those still to place. By name in each. */
export function fill(allocation: Allocation, confirmed: Registration[], peopleById: Map<string, Person>) {
  const name = (r: Registration) => peopleById.get(r.personId) ?? { firstName: '', lastName: '' }
  const rows = confirmed.toSorted((a, b) => byLastName(name(a), name(b)))
  const slotOf = new Map(allocation.placements.map((p) => [p.registrationId, p.slotId]))
  const slots: FilledSlot[] = allocation.slots.map((slot) => {
    const there = rows.filter((r) => slotOf.get(r.id) === slot.id)
    return { slot, rows: there, seats: seatsOf(there) }
  })
  const placed = new Set(slots.flatMap((s) => s.rows.map((r) => r.id)))
  return { slots, unplaced: rows.filter((r) => !placed.has(r.id)), slotOf }
}

/** « 42 / 50 », or « 42 » without a limit. */
export const filling = ({ slot, seats }: FilledSlot) => (slot.capacity ? `${seats} / ${slot.capacity}` : String(seats))

export const excess = ({ slot, seats }: FilledSlot) => (slot.capacity && seats > slot.capacity ? `${plural(seats - slot.capacity, 'place')} de trop` : '')

/** What placing automatically has just done. */
export function autoText(placed: number, unplaced: number): string {
  const done = placed ? `${plural(placed, 'personne placée', 'personnes placées')}.` : unplaced ? 'Personne n’a pu être placé.' : 'Tout le monde est déjà placé.'
  return unplaced ? `${done} ${plural(unplaced, 'personne n’a pas pu l’être', 'personnes n’ont pas pu l’être')} : il manque de la place.` : done
}
