/** Custom fields of the fiches: what the screens show and send. The API checks every value again. */
import type { CustomField, CustomValue, CustomValueInput, PersonCustomValue } from '@rassemble/shared'
import { formatDateYear } from '../../lib/format'
import type { FieldComparison } from './mergeUtils'

/** Same limits as the API. */
export const TEXT_MAX = 200
export const DAY_MIN = '1900-01-01'
export const DAY_MAX = '2100-12-31'

/** Values of one fiche by field id; a field not filled in is absent or undefined. */
export type CustomValues = Record<string, CustomValue | undefined>

export const valuesOf = (all: PersonCustomValue[], personId?: string): CustomValues => Object.fromEntries(all.filter((v) => v.personId === personId).map((v) => [v.fieldId, v.value]))

/** A value as text; empty when the field is not filled in, "Non" when the answer is no. */
export function customText(field: Pick<CustomField, 'type' | 'options'>, value: CustomValue | undefined): string {
  if (value === undefined) return ''
  if (typeof value === 'boolean') return value ? 'Oui' : 'Non'
  if (field.type === 'date') return formatDateYear(value)
  if (field.type === 'choice') return field.options.find((o) => o.id === value)?.name ?? ''
  return value
}

/** A blank text is a field left empty. */
const clean = (value: CustomValue | undefined) => (typeof value === 'string' ? value.trim() || undefined : value)

/** What to send after an edit: the fields changed, with what they held when the form opened; null for an empty one. A field deleted meanwhile is left out. */
export const changedValues = (fields: CustomField[], before: CustomValues, after: CustomValues): CustomValueInput[] =>
  fields.filter((f) => clean(after[f.id]) !== clean(before[f.id])).map((f) => ({ fieldId: f.id, value: clean(after[f.id]) ?? null, previous: before[f.id] ?? null }))

/** What was typed in fields deleted since: it can no longer be saved. `edited`: the fields changed in the form, as they were then. */
export const lostValues = (edited: CustomField[], fields: CustomField[], before: CustomValues, after: CustomValues): string[] =>
  edited.flatMap((f) => {
    const typed = clean(after[f.id])
    return typed === undefined || typed === clean(before[f.id]) || fields.some((x) => x.id === f.id) ? [] : [`« ${f.name} » (${customText(f, typed)})`]
  })

/** Messages by field id; empty when everything can be sent. */
export function customErrors(fields: { id: string; type: string }[], values: Record<string, unknown>): Record<string, string> {
  const wrong = fields.filter((f) => {
    const value = values[f.id]
    return f.type === 'date' && typeof value === 'string' && value !== '' && (value < DAY_MIN || value > DAY_MAX)
  })
  return Object.fromEntries(wrong.map((f) => [f.id, 'Choisissez une date entre 1900 et 2100.']))
}

/** Every value, once those of one fiche have changed. */
export function withValues(all: PersonCustomValue[], personId: string, inputs: CustomValueInput[]): PersonCustomValue[] {
  const changed = new Set(inputs.map((i) => i.fieldId))
  return [...all.filter((v) => v.personId !== personId || !changed.has(v.fieldId)), ...inputs.flatMap(({ fieldId, value }) => (value === null ? [] : [{ personId, fieldId, value }]))]
}

/** Fields filled in differently on two fiches: the only ones to choose. A value on one side only is kept. */
export function customDifferences(fields: CustomField[], all: PersonCustomValue[], keptId: string, absorbedId: string): FieldComparison[] {
  const kept = valuesOf(all, keptId)
  const absorbed = valuesOf(all, absorbedId)
  return fields
    .filter((f) => kept[f.id] !== undefined && absorbed[f.id] !== undefined && kept[f.id] !== absorbed[f.id])
    .map((f) => ({ field: f.id, label: f.name, kept: customText(f, kept[f.id]), absorbed: customText(f, absorbed[f.id]), canUnite: false }))
}
