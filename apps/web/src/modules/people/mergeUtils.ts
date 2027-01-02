import type { ListChoice, MergeChoices, MergePreview, Person } from '@rassemble/shared'
import { choiceName } from '../../lib/choices'
import { formatDateYear } from '../../lib/format'

export type MergeField = keyof MergeChoices

/** Fields in display order, with their label. */
const FIELD_LABEL: Record<MergeField, string> = {
  firstName: 'Prénom',
  lastName: 'Nom',
  gender: 'Genre',
  email: 'E-mail',
  phone: 'Téléphone',
  address: 'Adresse',
  city: 'Ville',
  birthdate: 'Date de naissance',
  status: 'Statut',
  joinedAt: 'Arrivé(e) le',
  tags: 'Étiquettes',
  notes: 'Remarques',
}
const FIELDS = Object.keys(FIELD_LABEL) as MergeField[]

/** A field as text, empty when the fiche does not have it. */
export function fieldText(person: Person, field: MergeField, statuses: ListChoice[]): string {
  switch (field) {
    case 'gender':
      return person.gender ? { F: 'Femme', M: 'Homme' }[person.gender] : ''
    case 'status':
      return choiceName(statuses, person.status) ?? person.status
    case 'birthdate':
    case 'joinedAt': {
      const day = person[field]
      return day ? formatDateYear(day) : ''
    }
    case 'tags':
      return (person.tags ?? []).join(', ')
    default:
      return person[field]?.trim() ?? ''
  }
}

export interface FieldComparison<F extends string = string> {
  field: F
  label: string
  kept: string
  absorbed: string
  /** Tags and notes can also be put together. */
  canUnite: boolean
}

/** The fields to choose: those with a different value on the two fiches. */
export const differences = (kept: Person, absorbed: Person, statuses: ListChoice[]): FieldComparison<MergeField>[] =>
  FIELDS.map((field) => ({
    field,
    label: FIELD_LABEL[field],
    kept: fieldText(kept, field, statuses),
    absorbed: fieldText(absorbed, field, statuses),
    canUnite: field === 'tags' || field === 'notes',
  })).filter((c) => c.kept !== c.absorbed)

/** Suggested choices: the kept fiche, completed by the other one where it is empty; the earliest arrival; tags and notes together. */
export function defaultChoices(kept: Person, absorbed: Person): MergeChoices {
  const pick = (field: MergeField) => (!fieldText(kept, field, []) && fieldText(absorbed, field, []) ? 'absorbed' : 'kept')
  return {
    firstName: pick('firstName'),
    lastName: pick('lastName'),
    gender: pick('gender'),
    email: pick('email'),
    phone: pick('phone'),
    address: pick('address'),
    city: pick('city'),
    birthdate: pick('birthdate'),
    status: pick('status'),
    joinedAt: kept.joinedAt && absorbed.joinedAt && absorbed.joinedAt < kept.joinedAt ? 'absorbed' : pick('joinedAt'),
    tags: 'both',
    notes: 'both',
  }
}

/** "3 (120,00 €), dont 1 déjà sur les deux fiches" */
export function relationText({ moved, merged, detail }: MergePreview['relations'][number]) {
  const total = `${moved + merged}${detail ? ` (${detail})` : ''}`
  return merged ? `${total}, dont ${merged} déjà sur les deux fiches` : total
}
