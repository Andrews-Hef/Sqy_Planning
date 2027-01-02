/** Champs personnalisés : lecture et enregistrement des valeurs. Les règles sont dans custom-fields.ts. */
import { BadRequestException, ConflictException } from '@nestjs/common'
import type { CustomField, CustomValueInput, PersonCustomValue } from '@rassemble/shared'
import { checkPrevious } from '../common/previous'
import type * as db from '../generated/prisma/client'
import type { Prisma } from '../generated/prisma/client'
import { inOrder, readInput, toCustomValue, type StoredValue } from './custom-fields'

type Tx = Prisma.TransactionClient

export const FIELD_INCLUDE = { options: { select: { id: true, name: true }, orderBy: { position: 'asc' } } } as const

/** What toCustomValue() needs, for a few rows. For many, readValues(). */
export const VALUE_INCLUDE = { choices: { select: { optionId: true } } } as const

export const toCustomField = (f: db.CustomField & { options: { id: string; name: string }[] }): CustomField => ({
  id: f.id,
  name: f.name,
  type: f.type,
  options: f.options.map(({ id, name }) => ({ id, name })),
})

export const listFields = async (tx: Tx) => (await tx.customField.findMany({ include: FIELD_INCLUDE, orderBy: { position: 'asc' } })).map(toCustomField)

/** Every field and every value. For admins only: see the comment of CustomField in schema.prisma. */
export async function loadCustomData(tx: Tx): Promise<{ fields: CustomField[]; values: PersonCustomValue[] }> {
  const values = await readValues(tx)
  return { fields: await listFields(tx), values }
}

/** The values of these fields, or all of them. The ticked choices are read apart: as an `include`, they would be looked for by thousands of pairs of ids. */
export async function readValues(tx: Tx, fieldIds?: string[]): Promise<PersonCustomValue[]> {
  const where = { fieldId: fieldIds && { in: fieldIds } }
  const rows = await tx.customValue.findMany({ where })
  const key = (v: { personId: string; fieldId: string }) => `${v.personId}|${v.fieldId}`
  const ticked = new Map<string, { optionId: string }[]>()
  for (const choice of await tx.customValueChoice.findMany({ where })) ticked.set(key(choice), [...(ticked.get(key(choice)) ?? []), choice])
  return rows.flatMap((v) => {
    const value = toCustomValue({ ...v, choices: ticked.get(key(v)) ?? [] })
    return value === undefined ? [] : [{ personId: v.personId, fieldId: v.fieldId, value }]
  })
}

/** Adds values to fields that are not filled in. */
export async function createCustomValues(tx: Tx, values: { personId: string; fieldId: string; stored: StoredValue }[]) {
  await tx.customValue.createMany({ data: values.map(({ personId, fieldId, stored: { choices: _, ...columns } }) => ({ personId, fieldId, ...columns })) })
  const ticked = values.flatMap(({ personId, fieldId, stored }) => stored.choices.map(({ optionId }) => ({ personId, fieldId, optionId })))
  if (ticked.length) await tx.customValueChoice.createMany({ data: ticked })
}

/**
 * Writes the values sent with a fiche; the other fields are left alone. Refused when one of them holds
 * something else than its `previous`. Call holdFields() first, and hold the fiche.
 */
export async function writeCustomValues(tx: Tx, personId: string, inputs: CustomValueInput[]) {
  const fields = new Map((await listFields(tx)).map((f) => [f.id, f]))
  const errors: string[] = []
  const writes = inputs.map(({ fieldId, value, previous }) => {
    const field = fields.get(fieldId)
    if (!field) throw new ConflictException('Un champ personnalisé de cette fiche vient d’être supprimé. Rien n’a été enregistré : rouvrez la fiche.')
    const read = readInput(field, value)
    if ('error' in read) errors.push(read.error)
    return { fieldId, previous, stored: 'error' in read ? null : read.stored }
  })
  if (errors.length) throw new BadRequestException(errors)
  const where = { personId, fieldId: { in: writes.map((w) => w.fieldId) } }
  const current = await tx.customValue.findMany({ where, include: VALUE_INCLUDE })
  const sent = Object.fromEntries(writes.map((w) => [w.fieldId, w.stored && toCustomValue(w.stored)]))
  const opened = Object.fromEntries(writes.flatMap((w) => (w.previous === undefined ? [] : [[w.fieldId, inOrder(w.previous)]])))
  const same = checkPrevious({ ...sent, previous: opened }, Object.fromEntries(current.map((v) => [v.fieldId, toCustomValue(v)])))
  if (same) return false
  await tx.customValue.deleteMany({ where })
  await createCustomValues(tx, writes.flatMap(({ fieldId, stored }) => (stored ? [{ personId, fieldId, stored }] : [])))
  return true
}
