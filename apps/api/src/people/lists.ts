/**
 * Listes de fiches : quelles fiches répondent aux critères d'une liste.
 * Règles pures, et seule source : le front reçoit le résultat, il ne le recalcule pas.
 */
import type { ListCriteria, Person } from '@rassemble/shared'
import { isInTeam } from '../services/rules'
import { fold } from './import'

/** What the criteria refer to, read from the database when the list is opened. */
export interface ListContext {
  /** Today, YYYY-MM-DD. */
  today: string
  /** The group and team named by the criteria; null when they no longer exist. */
  group: { memberIds: ReadonlySet<string> } | null
  team: { tag: string; leaderId: string | null } | null
  /** Everyone who is in a household. */
  housedIds: ReadonlySet<string>
}

/** Full years on `today`. Both dates are YYYY-MM-DD; someone born on 29 February turns a year older on 1 March. */
export function ageOn(today: string, birthdate: string): number {
  return Number(today.slice(0, 4)) - Number(birthdate.slice(0, 4)) - (today.slice(5) < birthdate.slice(5) ? 1 : 0)
}

/** True when `value` is between the bounds present, both included. */
const within = <T extends string | number>(value: T, min?: T, max?: T) => (min === undefined || value >= min) && (max === undefined || value <= max)

type Criterion = keyof ListCriteria
type Rule<K extends Criterion> = (person: Person, wanted: NonNullable<ListCriteria[K]>, ctx: ListContext) => boolean

/** One rule per criterion: the compiler refuses a criterion without its rule. */
const RULES: { [K in Criterion]: Rule<K> } = {
  status: (p, status) => p.status === status,
  tags: (p, { values, match }) => (match === 'all' ? values.every((t) => p.tags?.includes(t)) : values.some((t) => p.tags?.includes(t))),
  city: (p, city) => fold(p.city) === fold(city),
  groupId: (p, _, { group }) => !!group?.memberIds.has(p.id),
  teamId: (p, _, { team }) => !!team && isInTeam({ id: p.id, status: p.status, tags: p.tags ?? [] }, team),
  age: (p, { min, max }, { today }) => !!p.birthdate && within(ageOn(today, p.birthdate), min, max),
  joined: (p, { from, to }) => !!p.joinedAt && within(p.joinedAt, from, to),
  missing: (p, fields) => fields.every((f) => !p[f].trim()),
  household: (p, housed, { housedIds }) => housedIds.has(p.id) === housed,
}

const isKnown = (key: string): key is Criterion => Object.hasOwn(RULES, key)

function meets<K extends Criterion>(key: K, person: Person, criteria: ListCriteria, ctx: ListContext): boolean {
  const wanted = criteria[key]
  const rule: Rule<K> = RULES[key]
  return wanted === undefined || rule(person, wanted, ctx)
}

/** Why these criteria cannot be applied. The list must then show nothing: ignoring a criterion would let in the wrong people. */
export function listProblems(criteria: ListCriteria, { group, team }: Pick<ListContext, 'group' | 'team'>): string[] {
  const problems: string[] = []
  if (criteria.groupId && !group) problems.push('Le groupe choisi n’existe plus : choisissez-en un autre ou retirez ce critère.')
  if (criteria.teamId && !team) problems.push('L’équipe choisie n’existe plus : choisissez-en une autre ou retirez ce critère.')
  if (!Object.keys(criteria).every(isKnown)) problems.push('Cette liste contient un critère inconnu : enregistrez-la de nouveau.')
  return problems
}

/** The fiches that meet every criterion, in the same order. Check `listProblems` first. */
export function selectPeople<T extends Person>(people: T[], criteria: ListCriteria, ctx: ListContext): T[] {
  const keys = Object.keys(criteria).filter(isKnown)
  return people.filter((p) => keys.every((key) => meets(key, p, criteria, ctx)))
}

/** The criteria as they are stored: plain values, without the ones left empty. */
export function cleanCriteria({ status, tags, city, groupId, teamId, age, joined, missing, household }: ListCriteria): ListCriteria {
  const min = age?.min ?? undefined
  const max = age?.max ?? undefined
  const from = joined?.from || undefined
  const to = joined?.to || undefined
  return {
    ...(status && { status }),
    ...(tags?.values?.length && { tags: { values: [...tags.values], match: tags.match } }),
    ...(city && { city }),
    ...(groupId && { groupId }),
    ...(teamId && { teamId }),
    ...((min !== undefined || max !== undefined) && { age: { ...(min !== undefined && { min }), ...(max !== undefined && { max }) } }),
    ...((from || to) && { joined: { ...(from && { from }), ...(to && { to }) } }),
    ...(missing?.length && { missing: [...missing] }),
    ...(typeof household === 'boolean' && { household }),
  }
}

/** Why cleaned criteria cannot be saved, or null when they can. */
export function criteriaRefusal(criteria: ListCriteria): string | null {
  const { age, joined } = criteria
  if (!Object.keys(criteria).length) return 'Choisissez au moins un critère.'
  if (age?.min !== undefined && age.max !== undefined && age.min > age.max) return 'L’âge minimum dépasse l’âge maximum.'
  if (joined?.from && joined.to && joined.from > joined.to) return 'La première date d’arrivée est après la dernière.'
  return null
}
