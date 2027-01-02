import type { Announcement, CalendarEvent, Plan } from '@rassemble/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { EMPTY } from '../store/state'
import { useAppStore } from '../store/useAppStore'
import type { NewsItem } from './news'
import { NewsCard } from './NewsCard'

// What React reads when it renders to a string.
const initial = useAppStore.getInitialState()
afterEach(() => {
  Object.assign(initial, EMPTY)
  vi.useRealTimers()
})

const info = (n: number): NewsItem => ({ id: `a${n}`, announcement: { id: `a${n}`, title: `Info ${n}`, body: 'Texte' } as Announcement })
const event = (n: number): NewsItem => ({ id: `e${n}`, event: { id: `e${n}`, title: `Date ${n}`, start: '2027-01-09T09:00:00.000Z', durationMin: 60 } as CalendarEvent })
const text = (infos: NewsItem[], dated: NewsItem[]) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <NewsCard infos={infos} dated={dated} />
    </MemoryRouter>,
  ).replace(/<[^>]+>/g, ' ')

it('montre deux infos et trois dates, et mène aux autres', () => {
  const shown = text([1, 2, 3].map(info), [1, 2, 3, 4].map(event))
  for (const seen of ['Info 1', 'Info 2', 'Date 1', 'Date 3', 'Toutes les actualités']) expect(shown).toContain(seen)
  for (const hidden of ['Info 3', 'Date 4']) expect(shown).not.toContain(hidden)
})

it('reste utile quand il n’y a rien', () => {
  const shown = text([], [])
  for (const seen of ['Rien d’autre à signaler', 'Toutes les actualités']) expect(shown).toContain(seen)
})

it('annonce le prochain culte de chaque type à part, sans inscription', () => {
  vi.useFakeTimers({ now: new Date('2027-01-02T12:00:00Z') })
  const plan = (title: string, date: string, serviceTypeId = 'culte') => ({ id: title, serviceTypeId, title, date, items: [], assignments: [] }) as unknown as Plan
  Object.assign(initial, { plans: [plan('Suivante', '2027-01-16T09:00:00.000Z'), plan('Passée', '2026-12-26T09:00:00.000Z'), plan('Prochaine', '2027-01-09T09:00:00.000Z'), plan('Soirée', '2027-01-13T18:30:00.000Z', 'prière'), plan('Veillée', '2027-12-24T17:00:00.000Z', 'noël')] })
  const shown = text([], [])
  expect(shown).toMatch(/Prochaine\s+: samedi 9 janvier à 10:00.*Soirée\s+: mercredi 13 janvier à 19:30.*sans inscription/)
  expect(shown).not.toMatch(/Suivante|Passée|Veillée/)
})
