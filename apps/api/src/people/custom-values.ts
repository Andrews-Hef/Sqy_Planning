/** Champs personnalisés : lecture, verrous et enregistrement des valeurs. Les règles sont dans custom-fields.ts. */
import { BadRequestException, ConflictException } from '@nestjs/common'
import type { CustomField, CustomValueInput, PersonCustomValue } from '@rassemble/shared'
import type * as db from '../generated/prisma/client'
import type { Prisma } from '../generated/prisma/client'
import { readInput, toCustomValue } from './custom-fields'

type Tx = Prisma.TransactionClient

const LOCK = 'custom-fields'

/** Held to change the fields, until the end of the transaction: one change at a time, and no value being written. */
export const lockFields = (tx: Tx) => tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtext(${LOCK}))) AS l`

/** Held to write values: the fields stay as they are. Always taken before a fiche, to avoid deadlocks. */
export const holdFields = (tx: Tx) => tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock_shared(hashtext(${LOCK}))) AS l`

export const FIELD_INCLUDE = { options: { select: { id: true, name: true }, orderBy: { position: 'asc' } } } as const

export const toCustomField = (f: db.CustomField & { options: { id: string; name: string }[] }): CustomField => ({
  id: f.id,
  name: f.name,
  type: f.type,
  options: f.options.map(({ id, name }) => ({ id, name })),
})

export const listFields = async (tx: Tx) => (await tx.customField.findMany({ include: FIELD_INCLUDE, orderBy: { position: 'asc' } })).map(toCustomField)

/** Every field and every value. For admins only: see the comment of CustomField in schema.prisma. */
export async function loadCustomData(tx: Tx): Promise<{ fields: CustomField[]; values: PersonCustomValue[] }> {
  const values = await tx.customValue.findMany()
  return { fields: await listFields(tx), values: values.map((v) => ({ personId: v.personId, fieldId: v.fieldId, value: toCustomValue(v) })) }
}

/** Writes the values sent with a fiche; the other fields are left alone. Call holdFields() first. */
export async function writeCustomValues(tx: Tx, personId: string, inputs: CustomValueInput[]) {
  const fields = new Map((await listFields(tx)).map((f) => [f.id, f]))
  const errors: string[] = []
  const writes = inputs.map(({ fieldId, value }) => {
    const field = fields.get(fieldId)
    if (!field) throw new ConflictException('Un champ personnalisé de cette fiche vient d’être supprimé. Rien n’a été enregistré : rouvrez la fiche.')
    const read = readInput(field, value)
    if ('error' in read) errors.push(read.error)
    return { fieldId, columns: 'error' in read ? null : read.columns }
  })
  if (errors.length) throw new BadRequestException(errors)
  for (const { fieldId, columns } of writes) {
    if (columns) await tx.customValue.upsert({ where: { personId_fieldId: { personId, fieldId } }, create: { personId, fieldId, ...columns }, update: columns })
    else await tx.customValue.deleteMany({ where: { personId, fieldId } })
  }
}
