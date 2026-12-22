import type { Person, Registration } from '@rassemble/shared'
import { toCsv } from '../../lib/csv'
import { formatDateTime } from '../../lib/format'

/** Sign-ups of an event. Members type the answers themselves: `toCsv` keeps them from running as formulas. */
export const registrationsCsv = (registrations: Registration[], peopleById: Map<string, Person>, question?: string) =>
  toCsv([
    ['Nom', 'Prénom', 'E-mail', 'Téléphone', 'Places', 'Statut', question || 'Réponse', 'Inscrit le'],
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
      ]
    }),
  ])
