import type { Allocation, Person, Registration } from '@rassemble/shared'
import { toCsv } from '../../lib/csv'
import { formatDateTime } from '../../lib/format'

/** Sign-ups of an event, with one column a split (buses, rooms…). Members type the answers themselves: `toCsv` keeps them from running as formulas. */
export const registrationsCsv = (registrations: Registration[], peopleById: Map<string, Person>, question?: string, allocations: Allocation[] = []) => {
  const columns = allocations.map((a) => {
    const names = new Map(a.slots.map((s) => [s.id, s.name]))
    return { name: a.name, slotOf: new Map(a.placements.map((p) => [p.registrationId, names.get(p.slotId) ?? ''])) }
  })
  return toCsv([
    ['Nom', 'Prénom', 'E-mail', 'Téléphone', 'Places', 'Statut', question || 'Réponse', 'Inscrit le', ...columns.map((c) => c.name)],
    ...registrations.map((r) => {
      const p = peopleById.get(r.personId)
      return [
        p?.lastName ?? '',
        p?.firstName ?? '',
        p?.email ?? '',
        p?.phone ?? '',
        String(r.seats),
        r.status === 'confirmed' ? 'Confirmé' : 'Liste d’attente',
        r.answer,
        formatDateTime(r.createdAt),
        ...columns.map((c) => c.slotOf.get(r.id) ?? ''),
      ]
    }),
  ])
}
