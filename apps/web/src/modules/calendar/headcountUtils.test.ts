import type { Headcount } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import type { CalendarEntry } from './calendarUtils'
import { countableEntries, deletionNotice, detailLabel, draftFrom, headcountRows, readDraft, registrationsNotice, targetOf } from './headcountUtils'

const entry = (id: string, start: string, kind: CalendarEntry['kind'] = 'event'): CalendarEntry => ({
  id,
  kind,
  title: id,
  category: 'culte',
  start,
  durationMin: 60,
  location: '',
  checkInEnabled: true,
})
const entries = [entry('e1', '2026-12-01T10:00:00.000Z'), entry('p1', '2026-12-08T10:00:00.000Z', 'plan'), entry('e2', '2026-12-15T10:00:00.000Z'), entry('e3', '2027-01-01T10:00:00.000Z')]
const headcounts: Headcount[] = [
  { id: 'h1', eventId: 'e1', total: 1 },
  { id: 'h2', planId: 'p1', total: 110, adults: 88, children: 22 },
  { id: 'h3', eventId: 'supprimé', total: 5 },
]

it('headcountRows : du plus récent au plus ancien, sans ceux dont l’événement a disparu', () => {
  expect(headcountRows(headcounts, entries).map((r) => [r.headcount.id, r.entry.id])).toEqual([['h2', 'p1'], ['h1', 'e1']])
})

it('countableEntries : commencés et pas encore comptés', () => {
  expect(countableEntries(entries, headcounts, new Date('2026-12-21T10:00:00Z')).map((e) => e.id)).toEqual(['e2'])
  expect(countableEntries(entries, [], new Date('2026-12-15T10:00:00Z')).map((e) => e.id)).toEqual(['e2', 'p1', 'e1'])
})

it('targetOf distingue événement et célébration', () => {
  expect(entries.slice(0, 2).map(targetOf)).toEqual([{ eventId: 'e1' }, { planId: 'p1' }])
})

describe('readDraft', () => {
  const read = (total: string, adults = '', children = '') => readDraft({ total, adults, children })

  it('garde un zéro et laisse un détail vide non compté', () => {
    expect(read('0')).toEqual({ values: { total: 0, adults: undefined, children: undefined } })
    expect(read('80', '80', '0')).toEqual({ values: { total: 80, adults: 80, children: 0 } })
  })

  it('exige un total et des nombres entiers positifs', () => {
    expect(read('', '10')).toEqual({ problem: 'Indiquez le nombre total de présents.' })
    for (const bad of ['-1', '1.5', 'abc']) expect(read(bad), bad).toHaveProperty('problem')
    expect(read('10', '-1')).toHaveProperty('problem')
  })

  it('le détail complet fait le total ; partiel, il ne le dépasse pas', () => {
    expect(read('80', '60', '10')).toEqual({ problem: 'Adultes et enfants font 70, pas 80.' })
    expect(read('80', '81')).toEqual({ problem: 'Le détail dépasse le total.' })
    expect(read('80', '', '20')).toHaveProperty('values')
  })

  it('relit un comptage existant sans le changer', () => {
    expect(readDraft(draftFrom(headcounts[1]))).toEqual({ values: { total: 110, adults: 88, children: 22 } })
  })
})

it('libellés', () => {
  expect(headcounts.map(detailLabel)).toEqual(['', '88 adultes · 22 enfants', ''])
  expect(deletionNotice(headcounts, 'e1')).toBe(' Son comptage (1 présent) sera aussi supprimé.')
  expect(deletionNotice(headcounts, 'p1')).toContain('110 présents')
  expect(deletionNotice(headcounts, 'e2')).toBe('')
})

describe('registrationsNotice', () => {
  it('annonce les inscriptions perdues, liste d’attente comprise, et rien sans inscription', () => {
    expect(registrationsNotice({ confirmedSeats: 3, waitlistSeats: 2 })).toContain('5 places')
    expect(registrationsNotice({ confirmedSeats: 0, waitlistSeats: 0 })).toBe('')
    expect(registrationsNotice()).toBe('')
  })
})
