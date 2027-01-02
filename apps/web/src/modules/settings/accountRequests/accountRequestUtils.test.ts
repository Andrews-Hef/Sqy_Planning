import type { Account, AccountRequest, Person } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { accountWith, isOld, seen, similarPeople } from './accountRequestUtils'

const REQUEST: AccountRequest = { id: 'r', firstName: 'Jean-Marc', lastName: 'Petit', email: 'jm@exemple.fr', phone: '06 00 00 00 01', message: '', createdAt: '2027-01-02T10:00:00.000Z' }
const person = (id: string, over: Partial<Person> = {}): Person => ({ id, firstName: 'Autre', lastName: 'Personne', email: '', phone: '', address: '', city: '', status: 'membre', ...over })

describe('fiches proposées', () => {
  it('reconnaît l’adresse, le numéro et le nom, quelle que soit leur écriture', () => {
    const people = [
      person('rien'),
      person('nom', { firstName: 'PETIT', lastName: 'Jean Marc' }),
      person('numéro', { phone: '+33 6 00 00 00 01' }),
      person('tout', { firstName: 'Jean-Marc', lastName: 'Petit', email: 'JM@exemple.fr', phone: '0600000001' }),
    ]
    expect(similarPeople(REQUEST, people).map((s) => [s.person.id, s.same])).toEqual([
      ['tout', ['e-mail', 'téléphone', 'nom']],
      ['nom', ['nom']],
      ['numéro', ['téléphone']],
    ])
  })

  it('un numéro absent ne ressemble pas à un autre numéro absent', () => {
    expect(similarPeople({ ...REQUEST, phone: '' }, [person('rien')])).toEqual([])
  })
})

it('une demande est ancienne après 90 jours sans réponse', () => {
  const day = 24 * 3_600_000
  const sent = Date.parse(REQUEST.createdAt)
  expect([89, 90].map((days) => isOld(REQUEST, sent + days * day))).toEqual([false, true])
})

it('trouve le compte qui a déjà cette adresse', () => {
  const account: Account = { id: 'a', personId: 'p', email: 'jm@exemple.fr', role: 'member', status: 'active' }
  expect(accountWith(REQUEST, [account])).toBe(account)
  expect(accountWith(REQUEST, [{ ...account, email: 'autre@exemple.fr' }])).toBeUndefined()
})

it('envoie ce qui a été lu, fiche choisie comprise, sans l’identifiant', () => {
  expect(seen(REQUEST)).toEqual({ firstName: 'Jean-Marc', lastName: 'Petit', email: 'jm@exemple.fr', phone: '06 00 00 00 01', message: '' })
  expect(seen(REQUEST, person('p')).person).toEqual({ firstName: 'Autre', lastName: 'Personne', email: '', phone: '' })
})
