import type { Household, HouseholdRole, Person } from '@rassemble/shared'

export const HOUSEHOLD_ROLE_LABEL: Record<HouseholdRole, string> = { adulte: 'Adulte', enfant: 'Enfant' }

/** Age in full years on `today`. Both dates are YYYY-MM-DD. */
export const ageOn = (birthdate: string, today: string) =>
  Number(today.slice(0, 4)) - Number(birthdate.slice(0, 4)) - (today.slice(5) < birthdate.slice(5) ? 1 : 0)

/** Suggested role: child before the 18th birthday, adult otherwise or when the birth date is unknown. Both dates are YYYY-MM-DD. */
export function suggestedRole(birthdate: string | undefined, today: string): HouseholdRole {
  return birthdate && ageOn(birthdate, today) < 18 ? 'enfant' : 'adulte'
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
