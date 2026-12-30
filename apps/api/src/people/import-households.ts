/** Households named in an import or an export of fiches. */
import { BadRequestException, ConflictException } from '@nestjs/common'
import type { HouseholdRole, ImportHousehold } from '@rassemble/shared'
import { lockHousehold } from '../common/locks'
import { idWithin } from '../common/once'
import type { Prisma } from '../generated/prisma/client'
import { householdKey, type AnalyzedRow } from './import'

type Tx = Prisma.TransactionClient
type Named = Pick<AnalyzedRow, 'line' | 'household'>

const NAME_MAX = 80
const INCLUDE = { members: { select: { person: { select: { firstName: true, lastName: true } } }, orderBy: [{ role: 'asc' }, { personId: 'asc' }] } } satisfies Prisma.HouseholdInclude

/** The households of these rows, with those that already have the same name. */
export async function householdsOf(tx: Tx, rows: Named[]): Promise<ImportHousehold[]> {
  const byKey = new Map<string, ImportHousehold>()
  for (const { line, household } of rows) {
    if (!household) continue
    const key = householdKey(household.name)
    const found = byKey.get(key)
    if (found) found.lines.push(line)
    else byKey.set(key, { key, name: household.name, lines: [line], existing: [] })
  }
  if (!byKey.size) return []
  const names = await tx.household.findMany({ select: { id: true, name: true } })
  const ids = names.filter((h) => byKey.has(householdKey(h.name))).map((h) => h.id)
  const same = ids.length ? await tx.household.findMany({ where: { id: { in: ids } }, include: INCLUDE, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }) : []
  for (const { id, name, members } of same) {
    // The person may have been deleted between the two reads (common/snapshot.ts).
    byKey.get(householdKey(name))?.existing.push({ id, name, members: members.flatMap(({ person }) => (person ? [`${person.firstName} ${person.lastName}`] : [])) })
  }
  return [...byKey.values()]
}

/**
 * Puts the new fiches in their households: the one chosen among those of the same name, or a new one.
 * A name already taken without a choice is refused: only the admin knows whether it is the same family.
 */
export async function joinHouseholds(tx: Tx, importId: string, rows: (Named & { id: string })[], choices: Record<string, unknown>) {
  if (!rows.some((r) => r.household)) return
  const keys = new Set(rows.flatMap((r) => (r.household ? [householdKey(r.household.name)] : [])))
  const chosen = new Map(Object.entries(choices).filter(([key]) => keys.has(key)))
  const joined = [...new Set([...chosen.values()].filter((id) => id !== null))]
  if (joined.some((id) => typeof id !== 'string')) throw new BadRequestException('Choix de foyer invalide.')
  // Held before reading: from here, they keep their name and their members.
  for (const id of (joined as string[]).sort()) await lockHousehold(tx, id)

  const rowOf = new Map(rows.map((r) => [r.line, r]))
  const members: { householdId: string; personId: string; role: HouseholdRole }[] = []
  const created: { id: string; name: string }[] = []
  for (const { key, name, lines, existing } of await householdsOf(tx, rows)) {
    if (existing.length && !chosen.has(key)) throw new ConflictException(`Un foyer « ${name} » existe déjà : choisissez de le rejoindre ou d’en créer un autre. Rien n’a été enregistré.`)
    let id = (chosen.get(key) ?? null) as string | null
    if (id && !existing.some((h) => h.id === id)) throw new ConflictException(`Le foyer choisi pour « ${name} » a été renommé ou supprimé. Rien n’a été enregistré : choisissez de nouveau.`)
    if (!id) {
      // Below 0: never the id of a fiche, made from its line.
      id = idWithin(importId, -lines[0])
      created.push({ id, name })
    }
    for (const line of lines) {
      const row = rowOf.get(line)!
      members.push({ householdId: id, personId: row.id, role: row.household!.role })
    }
  }
  if (created.length) await tx.household.createMany({ data: created })
  await tx.householdMember.createMany({ data: members })
}

/**
 * The household of each fiche, for an export. Two households with the same name are numbered: an import
 * would otherwise make only one of them.
 */
export async function exportedHouseholds(tx: Tx, personIds: string[]) {
  const exported = new Set(personIds)
  const households = await tx.household.findMany({ include: { members: { select: { personId: true, role: true } } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
  const householdOf = new Map<string, { name: string; role: HouseholdRole }>()
  const present = households.map((h) => ({ ...h, members: h.members.filter((m) => exported.has(m.personId)) })).filter((h) => h.members.length)
  const used = new Set<string>()
  const reserved = new Set(present.map((h) => householdKey(h.name)))
  for (const { name, members } of present) {
    let unique = name
    for (let n = 2; used.has(householdKey(unique)); n++) {
      const suffix = ` (${n})`
      const next = name.slice(0, NAME_MAX - suffix.length) + suffix
      if (!reserved.has(householdKey(next))) unique = next
    }
    used.add(householdKey(unique))
    for (const { personId, role } of members) householdOf.set(personId, { name: unique, role })
  }
  return householdOf
}
