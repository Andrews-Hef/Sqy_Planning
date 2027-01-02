import type { Account, AccountRequest, AccountRequestSeen, Person } from '@rassemble/shared'
import { normalize } from '../../../lib/format'
import { phoneDigits } from '../../people/peopleSearch'

const OLD_AFTER_MS = 90 * 24 * 3_600_000

/** Without an answer for 90 days: pointed out, never erased by itself. */
export const isOld = (request: AccountRequest, now = Date.now()) => now - Date.parse(request.createdAt) >= OLD_AFTER_MS

export type Likeness = 'e-mail' | 'téléphone' | 'nom'
export interface Suggestion {
  person: Person
  same: Likeness[]
}

/** In any order, with or without hyphens: « Jean-Marc Petit » and « PETIT Jean Marc ». */
const nameKey = (p: { firstName: string; lastName: string }) => normalize(`${p.firstName} ${p.lastName}`).split(/[^a-z0-9]+/).filter(Boolean).sort().join(' ')

/** Fiches that may be the same person, those with the most in common first. Nothing is checked: an admin decides. */
export function similarPeople(request: AccountRequest, people: Person[]): Suggestion[] {
  const email = normalize(request.email)
  const phone = phoneDigits(request.phone)
  const name = nameKey(request)
  return people
    .map((person) => ({
      person,
      same: [
        ...(normalize(person.email ?? '') === email ? (['e-mail'] as const) : []),
        ...(phone && phoneDigits(person.phone ?? '') === phone ? (['téléphone'] as const) : []),
        ...(nameKey(person) === name ? (['nom'] as const) : []),
      ],
    }))
    .filter(({ same }) => same.length)
    .sort((a, b) => b.same.length - a.same.length)
}

/** Two accounts never share an address: such a request can only be refused. */
export const accountWith = (request: AccountRequest, accounts: Account[]) => accounts.find((a) => a.email === request.email)

const identity = ({ firstName, lastName, email = '', phone = '' }: Pick<Person, 'firstName' | 'lastName' | 'email' | 'phone'>) => ({ firstName, lastName, email, phone })

/** What the decision was taken on: the API refuses it if any of this has changed. */
export const seen = (request: AccountRequest, person?: Person): AccountRequestSeen => ({ ...identity(request), message: request.message, ...(person && { person: identity(person) }) })
