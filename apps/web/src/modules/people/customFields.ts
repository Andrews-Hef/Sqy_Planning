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
  if (Array.isArray(value)) return field.options.filter((o) => value.includes(o.id)).map((o) => o.name).join(', ')
  if (field.type === 'date') return formatDateYear(value)
  if (field.type === 'choice') return field.options.find((o) => o.id === value)?.name ?? ''
  return value
}

/** A blank text, or no ticked choice, is a field left empty. The choices are in the order of the API, without those removed since. */
function clean({ options }: CustomField, value: CustomValue | undefined): CustomValue | undefined {
  if (!Array.isArray(value)) return typeof value === 'string' ? value.trim() || undefined : value
  const chosen = value.filter((id) => options.some((o) => o.id === id)).sort()
  return chosen.length ? chosen : undefined
}

/** Both values, once cleaned, say the same. */
const same = (a: CustomValue | undefined, b: CustomValue | undefined) => (Array.isArray(a) && Array.isArray(b) ? a.join() === b.join() : a === b)

/** What to send after an edit: the fields changed, with what they held when the form opened; null for an empty one. A field deleted meanwhile is left out. */
export const changedValues = (fields: CustomField[], before: CustomValues, after: CustomValues): CustomValueInput[] =>
  fields.filter((f) => !same(clean(f, after[f.id]), clean(f, before[f.id]))).map((f) => ({ fieldId: f.id, value: clean(f, after[f.id]) ?? null, previous: before[f.id] ?? null }))

/** What was typed in fields deleted since: it can no longer be saved. `edited`: the fields changed in the form, as they were then. */
export const lostValues = (edited: CustomField[], fields: CustomField[], before: CustomValues, after: CustomValues): string[] =>
  edited.flatMap((f) => {
    const typed = clean(f, after[f.id])
    return typed === undefined || same(typed, clean(f, before[f.id])) || fields.some((x) => x.id === f.id) ? [] : [`« ${f.name} » (${customText(f, typed)})`]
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
    .filter((f) => kept[f.id] !== undefined && absorbed[f.id] !== undefined && !same(clean(f, kept[f.id]), clean(f, absorbed[f.id])))
    .map((f) => ({ field: f.id, label: f.name, kept: customText(f, kept[f.id]), absorbed: customText(f, absorbed[f.id]), canUnite: false }))
}
