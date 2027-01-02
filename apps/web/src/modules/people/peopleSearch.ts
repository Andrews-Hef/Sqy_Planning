import type { Person } from '@rassemble/shared'
import { normalize } from '../../lib/format'

/** The digits of a number written in any way: "+33 6 12…", "06.12…" and "0612…" are the same one. */
export const phoneDigits = (phone: string) => phone.replace(/^\s*(\+|00)33\s*(\(0\))?/, '0').replace(/\D/g, '')

const PHONE = /^[\d\s+().\-/]+$/

/** Name, e-mail, phone or city, whatever the accents, the capitals, or the way the phone is written. */
export function searchPeople<T extends Pick<Person, 'firstName' | 'lastName' | 'email' | 'phone' | 'city'>>(people: T[], query: string): T[] {
  const q = normalize(query.trim())
  if (!q) return people
  const number = PHONE.test(q) ? phoneDigits(q) : ''
  return people.filter((p) => normalize(`${p.firstName} ${p.lastName} ${p.email} ${p.phone} ${p.city}`).includes(q) || (number.length > 1 && phoneDigits(p.phone).includes(number)))
}
