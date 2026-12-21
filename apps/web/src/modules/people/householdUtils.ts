import type { Household, HouseholdRole, Person } from '@rassemble/shared'

export const HOUSEHOLD_ROLE_LABEL: Record<HouseholdRole, string> = { adulte: 'Adulte', enfant: 'Enfant' }

/** Suggested role: child before the 18th birthday, adult otherwise or when the birth date is unknown. Both dates are YYYY-MM-DD. */
export function suggestedRole(birthdate: string | undefined, today: string): HouseholdRole {
  if (!birthdate) return 'adulte'
  const majority = `${Number(birthdate.slice(0, 4)) + 18}${birthdate.slice(4)}`
  return majority > today ? 'enfant' : 'adulte'
}

/** Members with their fiche: adults first, then by first name. */
export function householdMembers(household: Household, peopleById: Map<string, Person>) {
  return household.members
    .flatMap(({ personId, role }) => {
      const person = peopleById.get(personId)
      return person ? [{ person, role }] : []
    })
    .sort((a, b) => a.role.localeCompare(b.role) || a.person.firstName.localeCompare(b.person.firstName, 'fr'))
}

/** Takes someone out of their household; a household left empty disappears, as on the server. */
export const withoutHouseholdMember = (households: Household[], personId: string) =>
  households.map((h) => ({ ...h, members: h.members.filter((m) => m.personId !== personId) })).filter((h) => h.members.length > 0)
