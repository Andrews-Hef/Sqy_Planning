import type { ContactField, CustomCriterion, CustomField, CustomFieldType, Group, ListCriteria, MembershipStatus, Person, Team } from '@rassemble/shared'
import { choiceName } from '../../lib/choices'
import { formatDateYear } from '../../lib/format'
import type { Data } from '../../store/state'

/** Who meets these criteria is decided by the API (apps/api/src/people/lists.ts): nothing here applies them. */

export const CONTACT_LABEL: Record<ContactField, string> = { email: 'E-mail', phone: 'Téléphone', address: 'Adresse' }
export const CONTACT_FIELDS = Object.keys(CONTACT_LABEL) as ContactField[]

/** Every tag carried by these fiches, sorted. */
export const tagsOf = (people: Person[]) => [...new Set(people.flatMap((p) => p.tags ?? []))].sort((a, b) => a.localeCompare(b, 'fr'))

/** What the list form holds: an empty string means "any". */
export interface ListForm {
  status: MembershipStatus | ''
  tags: string[]
  tagMatch: 'all' | 'any'
  city: string
  groupId: string
  teamId: string
  minAge: string
  maxAge: string
  joinedFrom: string
  joinedTo: string
  missing: ContactField[]
  household: '' | 'yes' | 'no'
  /** As typed: a date left empty is an empty string. */
  custom: CustomCriterion[]
}

export type CustomCondition = 'contains' | 'period' | 'yes' | 'no' | 'options' | 'empty'

const EMPTY_LABEL = 'Non renseigné'

/** What can be asked of a field, by type. */
export const CUSTOM_CONDITIONS: Record<CustomFieldType, [CustomCondition, string][]> = {
  text: [['contains', 'Contient…'], ['empty', EMPTY_LABEL]],
  date: [['period', 'Dans une période…'], ['empty', EMPTY_LABEL]],
  boolean: [['yes', 'Oui'], ['no', 'Non'], ['empty', EMPTY_LABEL]],
  choice: [['options', 'Un de ces choix…'], ['empty', EMPTY_LABEL]],
  choices: [['options', 'Contient un de ces choix…'], ['empty', EMPTY_LABEL]],
}

/** The criterion a condition starts with, to be completed in the form. */
const NEW_CRITERION: Record<CustomCondition, Omit<CustomCriterion, 'fieldId'>> = {
  contains: { contains: '' },
  period: { from: '', to: '' },
  yes: { flag: true },
  no: { flag: false },
  options: { options: [] },
  empty: { empty: true },
}

export function conditionOf(c: CustomCriterion): CustomCondition {
  if (c.empty) return 'empty'
  if (c.flag !== undefined) return c.flag ? 'yes' : 'no'
  if (c.options) return 'options'
  return c.contains === undefined ? 'period' : 'contains'
}

/** The criteria once this field's condition has changed; without one, the field is not a criterion any more. */
export function withCondition(all: CustomCriterion[], fieldId: string, condition: CustomCondition | ''): CustomCriterion[] {
  const others = all.filter((c) => c.fieldId !== fieldId)
  return condition ? [...others, { fieldId, ...NEW_CRITERION[condition] }] : others
}

const HOUSEHOLD_VALUE = { '': undefined, yes: true, no: false } as const

export function toListForm({ status, tags, city, groupId, teamId, age, joined, missing, household, custom }: ListCriteria): ListForm {
  return {
    status: status ?? '',
    tags: tags?.values ?? [],
    tagMatch: tags?.match ?? 'all',
    city: city ?? '',
    groupId: groupId ?? '',
    teamId: teamId ?? '',
    minAge: age?.min?.toString() ?? '',
    maxAge: age?.max?.toString() ?? '',
    joinedFrom: joined?.from ?? '',
    joinedTo: joined?.to ?? '',
    missing: missing ?? [],
    household: household === undefined ? '' : household ? 'yes' : 'no',
    custom: custom ?? [],
  }
}

const toAge = (value: string) => (value === '' ? undefined : Number(value))

/** A condition chosen but left blank is sent too, for the API to refuse it: dropping it would let more people in. */
const toCustomCriterion = ({ from, to, contains, ...rest }: CustomCriterion): CustomCriterion => ({
  ...rest,
  ...(from && { from }),
  ...(to && { to }),
  ...(contains !== undefined && { contains: contains.trim() }),
})

/** Only the criteria filled in; the API checks them. */
export function toCriteria(f: ListForm): ListCriteria {
  const household = HOUSEHOLD_VALUE[f.household]
  return {
    ...(f.status && { status: f.status }),
    ...(f.tags.length > 0 && { tags: { values: f.tags, match: f.tagMatch } }),
    ...(f.city.trim() && { city: f.city.trim() }),
    ...(f.groupId && { groupId: f.groupId }),
    ...(f.teamId && { teamId: f.teamId }),
    ...((f.minAge || f.maxAge) && { age: { min: toAge(f.minAge), max: toAge(f.maxAge) } }),
    ...((f.joinedFrom || f.joinedTo) && { joined: { from: f.joinedFrom || undefined, to: f.joinedTo || undefined } }),
    ...(f.missing.length > 0 && { missing: f.missing }),
    ...(household !== undefined && { household }),
    ...(f.custom.length > 0 && { custom: f.custom.map(toCustomCriterion) }),
  }
}

const describePeriod = (from: string | undefined, to: string | undefined) => {
  if (!from) return `jusqu’au ${formatDateYear(to!)}`
  return to ? `du ${formatDateYear(from)} au ${formatDateYear(to)}` : `depuis le ${formatDateYear(from)}`
}

function describeCustom(c: CustomCriterion, fields: CustomField[]) {
  const field = fields.find((f) => f.id === c.fieldId)
  if (!field) return 'Champ personnalisé : supprimé'
  const wanted = {
    empty: () => 'non renseigné',
    yes: () => 'oui',
    no: () => 'non',
    contains: () => `contient « ${c.contains} »`,
    options: () => c.options!.map((id) => field.options.find((o) => o.id === id)?.name ?? 'choix supprimé').join(' ou '),
    period: () => describePeriod(c.from, c.to),
  }
  return `${field.name} : ${wanted[conditionOf(c)]()}`
}

/** "De 18 à 25 ans", "À partir de 18 ans", "Jusqu’à 25 ans". */
function describeAge({ min, max }: NonNullable<ListCriteria['age']>) {
  if (min === undefined) return `Jusqu’à ${max} ans`
  return max === undefined ? `À partir de ${min} ans` : `De ${min} à ${max} ans`
}

/** The criteria in words, one text each. */
export function describeCriteria(c: ListCriteria, { statuses, groups, teams, customFields: fields }: Pick<Data, 'statuses' | 'customFields'> & { groups: Pick<Group, 'id' | 'name'>[]; teams: Pick<Team, 'id' | 'name'>[] }): string[] {
  const texts: string[] = []
  if (c.status) texts.push(`Statut : ${choiceName(statuses, c.status) ?? 'supprimé'}`)
  if (c.tags) texts.push(`Tags : ${c.tags.values.join(c.tags.match === 'all' ? ' et ' : ' ou ')}`)
  if (c.city) texts.push(`Ville : ${c.city}`)
  if (c.groupId) texts.push(`Groupe : ${groups.find((g) => g.id === c.groupId)?.name ?? 'supprimé'}`)
  if (c.teamId) texts.push(`Équipe : ${teams.find((t) => t.id === c.teamId)?.name ?? 'supprimée'}`)
  if (c.age) texts.push(describeAge(c.age))
  if (c.joined) texts.push(`Arrivée ${describePeriod(c.joined.from, c.joined.to)}`)
  if (c.missing) texts.push(`Sans ${c.missing.map((f) => CONTACT_LABEL[f].toLowerCase()).join(' ni ')}`)
  if (c.household !== undefined) texts.push(c.household ? 'Dans un foyer' : 'Sans foyer')
  if (c.custom) texts.push(...new Set(c.custom.map((x) => describeCustom(x, fields))))
  return texts
}
