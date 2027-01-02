/**
 * Champs personnalisés des fiches : règles pures.
 * La gestion des champs est dans custom-fields.controller.ts, l'enregistrement des valeurs dans custom-values.ts.
 */
import type { CustomField, CustomFieldOption, CustomFieldType, CustomValue, PersonCustomValue } from '@rassemble/shared'
import { isRealDay } from '../common/days'
import type * as db from '../generated/prisma/client'
import { FIELD_LABEL, fold, parseDate, parseTags, tagsText, type CustomTarget, type ExtraColumns } from './import'

export const FIELD_TYPES = ['text', 'date', 'boolean', 'choice', 'choices'] as const satisfies CustomFieldType[]
export const FIELDS_MAX = 20
export const NAME_MAX = 60
export const TEXT_MAX = 200
export const OPTIONS_MAX = 30
/** Same lower limit as the import of fiches; the upper one catches a mistyped year. */
const DAY_MIN = '1900-01-01'
const DAY_MAX = '2100-12-31'

/** A single line: no line break, tab or other control character. */
export const ONE_LINE = /^\P{Cc}*$/u
const SEVERAL_LINES = /^[\P{Cc}\t\n\r]*$/u

/** Two names are the same whatever the accents, case and spaces. Punctuation counts: "A+" is not "A-". */
export const nameKey = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

/** The columns every fiche already has: a second one with the same title would be confusing in the CSV file. */
/** « Notes »: the title of the remarks in the exports made before 2027. */
const BUILT_IN = new Set([...Object.values(FIELD_LABEL), 'Notes'].map(nameKey))

/** Why a field cannot take this name, or null. `others`: the names of the other fields. */
export function nameRefusal(name: string, others: string[]): string | null {
  if (BUILT_IN.has(nameKey(name))) return `Les fiches ont déjà un champ « ${name} ».`
  return others.some((o) => nameKey(o) === nameKey(name)) ? `Un champ porte déjà le nom « ${name} ».` : null
}

/** Why a field of this type cannot have these choices, or null. */
export function optionsRefusal(type: CustomFieldType, options: { id?: string; name: string }[]): string | null {
  if (type !== 'choice' && type !== 'choices') return options.length ? 'Seul un champ à choix a une liste de choix.' : null
  if (!options.length) return 'Ajoutez au moins un choix.'
  const seen = new Set<string>()
  for (const { name } of options) {
    if (seen.has(nameKey(name))) return `Le choix « ${name} » figure deux fois dans la liste.`
    seen.add(nameKey(name))
  }
  const ids = options.flatMap((o) => o.id ?? [])
  return new Set(ids).size < ids.length ? 'La liste des choix contient un doublon.' : null
}

/** Why these choices cannot be removed, or null. `uses`: number of fiches by choice id. */
export function removalRefusal(removed: CustomFieldOption[], uses: ReadonlyMap<string, number>): string | null {
  const used = removed.flatMap((o) => (uses.get(o.id) ? [`« ${o.name} » (${uses.get(o.id)! > 1 ? `${uses.get(o.id)} fiches` : '1 fiche'})`] : []))
  return used.length ? `Encore utilisé sur des fiches, donc impossible à retirer : ${used.join(', ')}. Changez d’abord la valeur sur ces fiches, ou renommez le choix.` : null
}

/** The columns of a single value: exactly one is filled. */
export type ValueColumns = Pick<db.CustomValue, 'text' | 'date' | 'flag' | 'optionId'>

/** What a fiche holds for a field: one column filled, or none and the ticked choices. */
export type StoredValue = ValueColumns & { choices: { optionId: string }[] }

export const EMPTY: ValueColumns = { text: null, date: null, flag: null, optionId: null }

/** What to store for a typed text: its columns, null when it is blank, or the reason to refuse it. */
export function readText(value: unknown, max: number, severalLines = false): { columns: ValueColumns | null } | { reason: string } {
  if (typeof value !== 'string' || !(severalLines ? SEVERAL_LINES : ONE_LINE).test(value)) return { reason: severalLines ? 'texte attendu' : 'texte sur une ligne attendu' }
  const text = value.trim()
  if (text.length > max) return { reason: `${max} caractères au maximum` }
  return { columns: text ? { ...EMPTY, text } : null }
}

type Named<T extends CustomFieldType> = Pick<CustomField, 'name' | 'options'> & { type: T }

/** The ids of the ticked choices, each one once, or why they are refused. */
export function readChoices({ name, options }: Omit<Named<'choices'>, 'type'>, value: unknown): { optionIds: string[] } | { error: string } {
  if (!Array.isArray(value) || value.length > options.length) return { error: `${name} : liste de choix attendue.` }
  const optionIds = [...new Set<unknown>(value)].filter((id): id is string => options.some((o) => o.id === id))
  return optionIds.length === new Set(value).size ? { optionIds } : { error: `${name} : un de ces choix n’existe pas ou plus.` }
}

/** What to store for a value of any other type: its columns, null to empty the field, or why it is refused. */
export function readSingle(field: Named<Exclude<CustomFieldType, 'choices'>>, value: unknown): { columns: ValueColumns | null } | { error: string } {
  const refuse = (reason: string) => ({ error: `${field.name} : ${reason}.` })
  if (value === null) return { columns: null }
  switch (field.type) {
    case 'boolean':
      return typeof value === 'boolean' ? { columns: { ...EMPTY, flag: value } } : refuse('oui ou non attendu')
    case 'date':
      return typeof value === 'string' && isRealDay(value) && value >= DAY_MIN && value <= DAY_MAX ? { columns: { ...EMPTY, date: new Date(value) } } : refuse('date invalide')
    case 'choice':
      return field.options.some((o) => o.id === value) ? { columns: { ...EMPTY, optionId: value as string } } : refuse('ce choix n’existe pas ou plus')
    case 'text': {
      const text = readText(value, TEXT_MAX)
      return 'reason' in text ? refuse(text.reason) : text
    }
  }
}

/**
 * What to store for a value typed on a fiche, null to empty the field, or why it is refused.
 * `false` is a value: only null, a blank text and no ticked choice empty a field.
 */
export function readInput({ name, type, options }: Pick<CustomField, 'name' | 'type' | 'options'>, value: unknown): { stored: StoredValue | null } | { error: string } {
  if (type !== 'choices') {
    const read = readSingle({ name, type, options }, value)
    return 'error' in read ? read : { stored: read.columns && { ...read.columns, choices: [] } }
  }
  const read = readChoices({ name, options }, value === null ? [] : value)
  if ('error' in read) return read
  return { stored: read.optionIds.length ? { ...EMPTY, choices: read.optionIds.map((optionId) => ({ optionId })) } : null }
}

const YES = ['oui', 'o', 'yes', 'y', 'vrai', 'true', '1']
const NO = ['non', 'n', 'no', 'faux', 'false', '0']

/** What readInput() expects, from a CSV cell: French or ISO dates, « Oui » / « Non », a choice by its name, several separated like the tags. */
function cellInput({ type, options }: CustomField, cell: string): { value: CustomValue } | { error: string } {
  const named = (name: string) => options.find((o) => nameKey(o.name) === nameKey(name))
  switch (type) {
    case 'text':
      return { value: cell }
    case 'date': {
      const day = parseDate(cell)
      return typeof day === 'string' ? { value: day } : day
    }
    case 'boolean': {
      const answer = fold(cell)
      return YES.includes(answer) || NO.includes(answer) ? { value: YES.includes(answer) } : { error: 'oui ou non attendu' }
    }
    case 'choice': {
      const option = named(cell)
      return option ? { value: option.id } : { error: 'ce choix ne figure pas dans la liste du champ' }
    }
    case 'choices': {
      const names = parseTags(cell)
      const unknown = names.filter((n) => !named(n)).map((n) => `« ${n} »`)
      return unknown.length ? { error: `${unknown.join(', ')} ne figure${unknown.length > 1 ? 'nt' : ''} pas dans la liste du champ` } : { value: [...new Set(names.flatMap((n) => named(n)?.id ?? []))] }
    }
  }
}

/** The custom fields as targets of an import: recognised by their name, with the rules of the form. */
export const importTargets = (fields: CustomField[]): CustomTarget[] =>
  fields.map((field) => ({
    key: `custom:${field.id}`,
    fieldId: field.id,
    name: field.name,
    isNamed: (header) => nameKey(header) === nameKey(field.name),
    read: (cell) => {
      const input = cellInput(field, cell)
      return 'error' in input ? { error: `${field.name} : ${input.error}.` } : readInput(field, input.value)
    },
  }))

/** Always in the same order, so that two values are compared whatever the order in which the choices were ticked. The screens follow that of the field. */
export const inOrder = <T extends CustomValue | null>(value: T): T => (Array.isArray(value) ? ([...value].sort() as T) : value)

/** The value held by a row. None: the choices were just emptied, between the reading of the row and theirs (common/snapshot.ts). */
export function toCustomValue({ choices, text, date, flag, optionId }: StoredValue): CustomValue | undefined {
  if (choices.length) return inOrder(choices.map((c) => c.optionId))
  return [text, date, flag, optionId].every((c) => c === null) ? undefined : toSingleValue({ text, date, flag, optionId })
}

/** The value held by the columns of any type but several choices. */
export const toSingleValue = (v: ValueColumns): string | boolean => v.text ?? v.optionId ?? v.date?.toISOString().slice(0, 10) ?? v.flag === true

/** A value as text, for a CSV file. Several choices are separated like the tags of a fiche. */
export function valueText(field: Pick<CustomField, 'type' | 'options'>, value: CustomValue | undefined): string {
  if (value === undefined) return ''
  if (typeof value === 'boolean') return value ? 'Oui' : 'Non'
  if (Array.isArray(value)) return tagsText(field.options.filter((o) => value.includes(o.id)).map((o) => o.name))
  if (field.type === 'date') return value.split('-').reverse().join('/')
  if (field.type === 'choice') return field.options.find((o) => o.id === value)?.name ?? ''
  return value
}

/** One column per field for the CSV file of the fiches. */
export function customColumns({ fields, values }: { fields: CustomField[]; values: PersonCustomValue[] }): ExtraColumns {
  const cellKey = (personId: string, fieldId: string) => `${personId}|${fieldId}`
  const byCell = new Map(values.map((v) => [cellKey(v.personId, v.fieldId), v.value]))
  return {
    headers: fields.map((f) => f.name),
    cellsOf: (personId) => fields.map((f) => valueText(f, byCell.get(cellKey(personId, f.id)))),
  }
}
