import type { Allocation, Person, Registration } from '@rassemble/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it } from 'vitest'
import { MyPlaces } from '../../portal/MyPlaces'
import { EMPTY } from '../../store/state'
import { useAppStore } from '../../store/useAppStore'
import { AllocationsSection } from './AllocationsSection'
import { autoText } from './allocationUtils'
import { registrationsCsv } from './registrationsCsv'

// What React reads when it renders to a string.
const initial = useAppStore.getInitialState()
afterEach(() => {
  Object.assign(initial, EMPTY)
})

const person = (id: string, firstName: string) => ({ id, firstName, lastName: 'Essai', tags: [], email: '', phone: '' }) as unknown as Person
const signUp = (id: string, seats: number): Registration => ({ id, eventId: 'e', personId: id, seats, answer: '', status: 'confirmed', createdAt: '2027-01-01T10:00:00.000Z' })
const people = [person('a', 'Ana'), person('b', 'Bob'), person('c', 'Carl')]
const confirmed = [signUp('a', 2), signUp('b', 3), signUp('c', 1)]
const bus: Allocation = { id: 'r', eventId: 'e', name: 'Bus', shown: false, slots: [{ id: '1', name: 'Bus 1', capacity: 3 }, { id: '2', name: 'Bus 2' }], placements: [{ registrationId: 'a', slotId: '1' }, { registrationId: 'b', slotId: '1' }] }

const html = (permissions: 'events'[]) => {
  Object.assign(initial, { currentUserId: 'moi', permissions, people, allocations: [bus] })
  return renderToStaticMarkup(<AllocationsSection eventId="e" confirmed={confirmed} />)
}
const text = (markup: string) => markup.replace(/<select.*?<\/select>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

it('montre qui reste à placer, le remplissage et les places de trop', () => {
  expect(text(html(['events']))).toMatch(/Bus 1 personne à placer .*À placer 1 Carl Essai .*Bus 1 5 \/ 3 2 places de trop Ana Essai · 2 places Bob Essai · 3 places Bus 2 0 Personne pour l’instant/)
})

it('propose à qui gère les événements de placer chacun, avec un nom pour chaque liste', () => {
  const markup = html(['events'])
  expect(markup).toContain('aria-label="Bus : emplacement de Carl Essai"')
  expect(markup).toContain('aria-label="Montrer aux inscrits : Bus"')
  expect(markup).toContain('Nouvelle répartition')
})

it('ne propose rien à changer à qui ne fait que lire', () => {
  const markup = html([])
  expect(text(markup)).toContain('Carl Essai')
  expect(markup).not.toMatch(/<select|<input|<button/)
})

it('dit combien n’ont pas pu être placés', () => {
  expect(autoText(3, 0)).toBe('3 personnes placées.')
  expect(autoText(1, 2)).toBe('1 personne placée. 2 personnes n’ont pas pu l’être : il manque de la place.')
  expect(autoText(0, 1)).toBe('Personne n’a pu être placé. 1 personne n’a pas pu l’être : il manque de la place.')
})

it('ajoute au fichier une colonne par répartition', () => {
  const csv = registrationsCsv(confirmed, new Map(people.map((p) => [p.id, p])), '', [bus])
  const lines = csv.trim().split(/\r?\n/)
  expect(lines[0]).toMatch(/Inscrit le.{1,3}Bus"?$/)
  expect(lines[1]).toMatch(/Bus 1"?$/)
  expect(lines[3]).not.toContain('Bus 1')
})

it('montre sur mon inscription mon emplacement seulement', () => {
  Object.assign(initial, { myPlaces: [{ registrationId: 'a', allocation: 'Bus', slot: 'Bus 1' }, { registrationId: 'b', allocation: 'Bus', slot: 'Bus 2' }] })
  expect(text(renderToStaticMarkup(<MyPlaces registrationId="a" />)).trim()).toBe('Bus : Bus 1')
  expect(renderToStaticMarkup(<MyPlaces registrationId="z" />)).toBe('')
})
