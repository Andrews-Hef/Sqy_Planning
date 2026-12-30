import type { Announcement } from '@rassemble/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import type { CalendarEntry } from '../modules/calendar/calendarUtils'
import { NewsCard } from './NewsCard'

const announcement = (n: number) => ({ id: `a${n}`, title: `Annonce ${n}`, body: 'Texte', location: '' }) as Announcement
const event = (n: number) => ({ id: `e${n}`, title: `Date ${n}`, start: '2027-01-09T09:00:00.000Z', durationMin: 60 }) as CalendarEntry
const text = (announcements: Announcement[], events: CalendarEntry[]) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <NewsCard announcements={announcements} events={events} />
    </MemoryRouter>,
  ).replace(/<[^>]+>/g, ' ')

it('montre trois annonces et trois dates, et dit combien il y a d’annonces en tout', () => {
  const shown = text([1, 2, 3, 4].map(announcement), [1, 2, 3, 4].map(event))
  for (const seen of ['Annonce 1', 'Annonce 3', 'Date 1', 'Date 3', 'Lire les 4 annonces']) expect(shown).toContain(seen)
  for (const hidden of ['Annonce 4', 'Date 4']) expect(shown).not.toContain(hidden)
})

it('reste utile quand il n’y a rien', () => {
  const shown = text([], [])
  for (const seen of ['Aucune annonce en ce moment.', 'Proposer une annonce', 'Aucun événement à venir.']) expect(shown).toContain(seen)
})
