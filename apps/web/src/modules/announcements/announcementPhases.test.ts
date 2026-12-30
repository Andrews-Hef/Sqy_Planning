import type { Announcement } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { announcementsByPhase, newsOf } from './announcementUtils'

const announcement = (title: string, startDate: string, endDate: string, more: Partial<Announcement> = {}) => ({ id: title, title, startDate, endDate, status: 'accepted', channels: ['portail'], ...more }) as Announcement

describe('page Annonces des membres', () => {
  it('range chaque annonce une seule fois : en ce moment, à venir, passée', () => {
    const { current, upcoming, past } = announcementsByPhase(
      [
        announcement('finie', '2026-12-01', '2026-12-05'),
        announcement('finie hier', '2026-12-01', '2026-12-29'),
        announcement('plus tard', '2027-02-01', '2027-02-05'),
        announcement('bientôt', '2026-12-31', '2027-01-05'),
        announcement('a lieu après sa diffusion', '2026-12-01', '2026-12-29', { eventDate: '2027-01-02' }),
        announcement('premier jour', '2026-12-30', '2027-01-05', { eventDate: '2027-01-05' }),
        announcement('dernier jour', '2026-12-20', '2026-12-30'),
        announcement('en attente', '2026-12-30', '2026-12-30', { status: 'pending' }),
        announcement('pour le culte', '2026-12-30', '2026-12-30', { channels: ['culte'] }),
      ],
      '2026-12-30',
    )
    const titles = (list: Announcement[]) => list.map((a) => a.title)
    expect(titles(current)).toEqual(['dernier jour', 'premier jour'])
    expect(titles(upcoming)).toEqual(['bientôt', 'a lieu après sa diffusion', 'plus tard'])
    expect(titles(past)).toEqual(['finie hier', 'finie'])
  })

  it('signale une semaine les nouvelles et les modifiées', () => {
    const now = Date.parse('2026-12-30T12:00:00Z')
    expect(newsOf({ publishedAt: '2026-12-28T12:00:00Z' }, now)).toBe('new')
    expect(newsOf({ publishedAt: '2026-12-01T12:00:00Z', changedAt: '2026-12-29T12:00:00Z' }, now)).toBe('changed')
    expect(newsOf({ publishedAt: '2026-12-01T12:00:00Z', changedAt: '2026-12-10T12:00:00Z' }, now)).toBeUndefined()
    expect(newsOf({}, now)).toBeUndefined()
  })
})
