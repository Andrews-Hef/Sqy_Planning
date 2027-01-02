/**
 * Listes de fiches : quelles fiches répondent aux critères d'une liste.
 * Règles pures, et seule source : le front reçoit le résultat, il ne le recalcule pas.
 */
import type { CustomCriterion, CustomField, CustomFieldType, CustomValue, ListChoice, ListCriteria, Person } from '@rassemble/shared'
import { ageOn } from '../common/days'
import { isInTeam } from '../services/rules'
import { nameKey } from './custom-fields'
import { fold } from './import'

/** What the criteria refer to, read from the database when the list is opened. */
export interface ListContext {
  /** Today, YYYY-MM-DD. */
  today: string
  /** The group and team named by the criteria; null when they no longer exist. */
  group: { memberIds: ReadonlySet<string> } | null
  team: { tag: string; leaderId: string | null } | null
  /** Every status a fiche may have; empty when no criterion names one. */
  statuses: ListChoice[]
  /** Everyone who is in a household. */
  housedIds: ReadonlySet<string>
  /** Every custom field, and what a fiche holds; undefined when it is not filled in. */
  fields: CustomField[]
  customValue: (personId: string, fieldId: string) => CustomValue | undefined
}

/** What the criteria name, and which may have been deleted since. */
export type ListTargets = Pick<ListContext, 'group' | 'team' | 'statuses' | 'fields'>

/** True when `value` is between the bounds present, both included. */
const within = <T extends string | number>(value: T, min?: T, max?: T) => (min === undefined || value >= min) && (max === undefined || value <= max)

/** The conditions of each type of field, besides `empty`. */
const CONDITIONS: Record<CustomFieldType, (keyof CustomCriterion)[]> = { text: ['contains'], date: ['from', 'to'], boolean: ['flag'], choice: ['options'], choices: ['options'] }

/** Whether a value meets a criterion. Without a condition it knows, nobody does. */
function meetsCustom({ empty, contains, from, to, flag, options }: CustomCriterion, value: CustomValue | undefined): boolean {
  if (empty || value === undefined) return !!empty && value === undefined
  if (typeof value === 'boolean') return value === flag
  if (Array.isArray(value)) return !!options?.some((id) => value.includes(id))
  if (contains !== undefined) return nameKey(value).includes(nameKey(contains))
  if (options) return options.includes(value)
  return (from !== undefined || to !== undefined) && within(value, from, to)
}

/** Why a criterion on a custom field cannot be applied, or null. */
function customProblem(criterion: CustomCriterion, fields: CustomField[]): string | null {
  const { fieldId, ...conditions } = criterion
  const field = fields.find((f) => f.id === fieldId)
  if (!field) return 'Un champ personnalisé choisi n’existe plus : choisissez-en un autre ou retirez ce critère.'
  const given = Object.keys(conditions)
  const allowed: string[] = criterion.empty ? ['empty'] : CONDITIONS[field.type]
  const isBlank = (criterion.contains !== undefined && !nameKey(criterion.contains)) || criterion.options?.length === 0
  if (!given.length || isBlank) return `« ${field.name} » : précisez ce que vous cherchez, ou retirez ce critère.`
  if (!given.every((key) => allowed.includes(key))) return `« ${field.name} » : ce critère ne convient pas à ce champ.`
  if (criterion.options?.some((id) => !field.options.some((o) => o.id === id))) return `« ${field.name} » : un des choix demandés n’existe plus. Choisissez-en un autre ou retirez ce critère.`
  return criterion.from && criterion.to && criterion.from > criterion.to ? `« ${field.name} » : la première date est après la dernière.` : null
}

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
  custom: (p, wanted, { customValue }) => wanted.every((c) => meetsCustom(c, customValue(p.id, c.fieldId))),
}

const isKnown = (key: string): key is Criterion => Object.hasOwn(RULES, key)

function meets<K extends Criterion>(key: K, person: Person, criteria: ListCriteria, ctx: ListContext): boolean {
  const wanted = criteria[key]
  const rule: Rule<K> = RULES[key]
  return wanted === undefined || rule(person, wanted, ctx)
}

/** Why these criteria cannot be applied. The list must then show nothing: ignoring a criterion would let in the wrong people. */
export function listProblems(criteria: ListCriteria, { group, team, statuses, fields }: ListTargets): string[] {
  const problems: string[] = []
  if (criteria.status && !statuses.some((s) => s.id === criteria.status)) problems.push('Le statut choisi n’existe plus : choisissez-en un autre ou retirez ce critère.')
  if (criteria.groupId && !group) problems.push('Le groupe choisi n’existe plus : choisissez-en un autre ou retirez ce critère.')
  if (criteria.teamId && !team) problems.push('L’équipe choisie n’existe plus : choisissez-en une autre ou retirez ce critère.')
  problems.push(...new Set(criteria.custom?.flatMap((c) => customProblem(c, fields) ?? [])))
  if (!Object.keys(criteria).every(isKnown)) problems.push('Cette liste contient un critère inconnu : enregistrez-la de nouveau.')
  return problems
}

/** The fiches that meet every criterion, in the same order. Check `listProblems` first. */
export function selectPeople<T extends Person>(people: T[], criteria: ListCriteria, ctx: ListContext): T[] {
  const keys = Object.keys(criteria).filter(isKnown)
  return people.filter((p) => keys.every((key) => meets(key, p, criteria, ctx)))
}

/** Every condition received, even one left empty: customProblem() then refuses it, rather than letting everyone in. */
const cleanCustom = ({ fieldId, empty, contains, from, to, flag, options }: CustomCriterion): CustomCriterion => ({
  fieldId,
  ...(empty && { empty }),
  ...(contains !== undefined && { contains }),
  ...(from && { from }),
  ...(to && { to }),
  ...(flag !== undefined && { flag }),
  ...(options && { options: [...options] }),
})

/** The criteria as they are stored: plain values, without the ones left empty. */
export function cleanCriteria({ status, tags, city, groupId, teamId, age, joined, missing, household, custom }: ListCriteria): ListCriteria {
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
    ...(custom?.length && { custom: custom.map(cleanCustom) }),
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
