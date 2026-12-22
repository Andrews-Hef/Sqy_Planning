import type { ContactField, Group, ListCriteria, MembershipStatus, Person, Team } from '@rassemble/shared'
import { MEMBERSHIP_LABEL } from '../../components/ui/Badge'
import { formatDateYear } from '../../lib/format'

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
}

const HOUSEHOLD_VALUE = { '': undefined, yes: true, no: false } as const

export function toListForm({ status, tags, city, groupId, teamId, age, joined, missing, household }: ListCriteria): ListForm {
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
  }
}

const toAge = (value: string) => (value === '' ? undefined : Number(value))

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
  }
}

/** "De 18 à 25 ans", "À partir de 18 ans", "Jusqu’à 25 ans". */
function describeAge({ min, max }: NonNullable<ListCriteria['age']>) {
  if (min === undefined) return `Jusqu’à ${max} ans`
  return max === undefined ? `À partir de ${min} ans` : `De ${min} à ${max} ans`
}

function describeJoined({ from, to }: NonNullable<ListCriteria['joined']>) {
  if (!from) return `Arrivée jusqu’au ${formatDateYear(to!)}`
  return to ? `Arrivée du ${formatDateYear(from)} au ${formatDateYear(to)}` : `Arrivée depuis le ${formatDateYear(from)}`
}

/** The criteria in words, one text each. */
export function describeCriteria(c: ListCriteria, groups: Pick<Group, 'id' | 'name'>[], teams: Pick<Team, 'id' | 'name'>[]): string[] {
  const texts: string[] = []
  if (c.status) texts.push(`Statut : ${MEMBERSHIP_LABEL[c.status]}`)
  if (c.tags) texts.push(`Tags : ${c.tags.values.join(c.tags.match === 'all' ? ' et ' : ' ou ')}`)
  if (c.city) texts.push(`Ville : ${c.city}`)
  if (c.groupId) texts.push(`Groupe : ${groups.find((g) => g.id === c.groupId)?.name ?? 'supprimé'}`)
  if (c.teamId) texts.push(`Équipe : ${teams.find((t) => t.id === c.teamId)?.name ?? 'supprimée'}`)
  if (c.age) texts.push(describeAge(c.age))
  if (c.joined) texts.push(describeJoined(c.joined))
  if (c.missing) texts.push(`Sans ${c.missing.map((f) => CONTACT_LABEL[f].toLowerCase()).join(' ni ')}`)
  if (c.household !== undefined) texts.push(c.household ? 'Dans un foyer' : 'Sans foyer')
  return texts
}
