/** Lecture et remplacement des choix en base. Les règles pures sont dans rules.ts. */
import type { ChoiceColor, ChoiceList, ListChoice } from '@rassemble/shared'
import { Prisma } from '../generated/prisma/client'
import { keptReason } from './rules'

type Tx = Prisma.TransactionClient

interface ChoiceRow {
  id: string
  name: string
  color: ChoiceColor
  position: number
}

/** The part of a Prisma table used here: the three are the same. */
interface ChoiceTable {
  findMany(args: { orderBy: { position: 'asc' } }): PromiseLike<ChoiceRow[]>
  create(args: { data: Omit<ChoiceRow, 'id'> & { id?: string } }): PromiseLike<ChoiceRow>
  update(args: { where: { id: string }; data: Partial<ChoiceRow> }): PromiseLike<ChoiceRow>
  delete(args: { where: { id: string } }): PromiseLike<unknown>
}

interface Source {
  table: string
  of: (tx: Tx) => ChoiceTable
  /** The columns with a foreign key to it, in the order of common/locks.ts. */
  usedBy: { table: string; column: string; words: readonly [one: string, many: string] }[]
}

const SOURCES: Record<ChoiceList, Source> = {
  statuses: { table: 'membership_statuses', of: (tx) => tx.membershipStatus, usedBy: [{ table: 'people', column: 'status', words: ['fiche', 'fiches'] }] },
  eventCategories: {
    table: 'event_categories',
    of: (tx) => tx.eventCategory,
    usedBy: [
      { table: 'events', column: 'category', words: ['événement', 'événements'] },
      { table: 'service_types', column: 'category', words: ['type de culte', 'types de culte'] },
    ],
  },
  groupCategories: { table: 'group_categories', of: (tx) => tx.groupCategory, usedBy: [{ table: 'groups', column: 'category', words: ['groupe', 'groupes'] }] },
}

export const choiceTable = (tx: Tx, list: ChoiceList) => SOURCES[list].of(tx)

const toListChoice =
  (list: ChoiceList) =>
  ({ id, name, color }: Omit<ChoiceRow, 'position'>): ListChoice => {
    const kept = keptReason(list, id)
    return { id, name, color, ...(kept && { kept }) }
  }

/** The choices of a list, in order. */
export const listChoices = async (tx: Tx, list: ChoiceList): Promise<ListChoice[]> => (await choiceTable(tx, list).findMany({ orderBy: { position: 'asc' } })).map(toListChoice(list))

const sql = (name: string) => Prisma.raw(`"${name}"`)

/** What uses a choice, each with its words. A saved list of fiches names a status without a foreign key. */
export async function countUses(tx: Tx, list: ChoiceList, id: string) {
  const counts: { count: number; words: readonly [string, string] }[] = []
  for (const { table, column, words } of SOURCES[list].usedBy) {
    const [{ count }] = await tx.$queryRaw<{ count: number }[]>`SELECT count(*)::int AS count FROM ${sql(table)} WHERE ${sql(column)} = ${id}`
    counts.push({ count, words })
  }
  if (list === 'statuses') counts.push({ count: await tx.personList.count({ where: { criteria: { path: ['status'], equals: id } } }), words: ['liste enregistrée', 'listes enregistrées'] })
  return counts
}

/**
 * Before a choice is removed: holds what uses it, then the choice itself. From there nobody can take it any more:
 * the foreign key makes them wait, then refuses them. The rows come first, because giving one of them another choice
 * holds the row, then the choice.
 */
export async function holdUses(tx: Tx, list: ChoiceList, id: string) {
  const { table: choices, usedBy } = SOURCES[list]
  for (const { table, column } of usedBy) await tx.$queryRaw`SELECT "id" FROM ${sql(table)} WHERE ${sql(column)} = ${id} ORDER BY "id" FOR NO KEY UPDATE`
  if (list === 'statuses') await tx.$queryRaw`SELECT "id" FROM "person_lists" WHERE "criteria"->>'status' = ${id} ORDER BY "id" FOR NO KEY UPDATE`
  await tx.$queryRaw`SELECT "id" FROM ${sql(choices)} WHERE "id" = ${id} FOR UPDATE`
}

/** Everything that uses `id` takes `replacement`. */
export async function replaceChoice(tx: Tx, list: ChoiceList, id: string, replacement: string) {
  for (const { table, column } of SOURCES[list].usedBy) await tx.$executeRaw`UPDATE ${sql(table)} SET ${sql(column)} = ${replacement} WHERE ${sql(column)} = ${id}`
  if (list === 'statuses') await tx.$executeRaw`UPDATE "person_lists" SET "criteria" = jsonb_set("criteria", '{status}', to_jsonb(${replacement}::text)) WHERE "criteria"->>'status' = ${id}`
}
