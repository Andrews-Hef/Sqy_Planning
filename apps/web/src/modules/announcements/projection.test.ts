import { describe, expect, it } from 'vitest'
import type { Announcement } from '@rassemble/shared'
import { announcementDigest, projectionText } from './announcementUtils'

const announcement = (overrides: Partial<Announcement> = {}): Announcement => ({
  id: '1',
  kind: 'information',
  title: 'Rencontre',
  body: 'Bienvenue à tous.',
  startDate: '2026-12-20',
  endDate: '2026-12-27',
  contact: 'Contact fictif',
  location: '',
  audience: '',
  link: 'https://exemple.fr',
  channels: ['culte'],
  status: 'accepted',
  ...overrides,
})

describe('projectionText', () => {
  it('retient les annonces acceptées pour le culte aux deux bornes incluses', () => {
    const items = [
      announcement(),
      announcement({ title: 'En attente', status: 'pending' }),
      announcement({ title: 'Refusée', status: 'rejected' }),
      announcement({ title: 'Portail', channels: ['portail'] }),
      announcement({ title: 'Site', channels: ['site'] }),
    ]
    const expected = 'Rencontre\nBienvenue à tous.'
    expect(projectionText(items, '2026-12-20')).toBe(expected)
    expect(projectionText(items, '2026-12-27')).toBe(expected)
    expect(projectionText(items, '2026-12-19')).toBe('')
    expect(projectionText(items, '2026-12-28')).toBe('')
    expect(projectionText(items, '')).toBe('')
  })

  it('trie par début puis titre sans modifier la liste', () => {
    const items = [
      announcement({ title: 'Zèbre' }),
      announcement({ title: 'Plus tard', startDate: '2026-12-22' }),
      announcement({ title: 'Église' }),
    ]
    const original = [...items]
    expect(projectionText(items, '2026-12-23')).toBe(
      'Église\nBienvenue à tous.\n\nZèbre\nBienvenue à tous.\n\nPlus tard\nBienvenue à tous.',
    )
    expect(items).toEqual(original)
  })

  it('inclut les détails utiles sans contact, lien ni métadonnées', () => {
    const item = announcement({
      eventDate: '2026-12-25',
      eventTime: '15:00',
      location: 'Salle 2',
      audience: 'Les familles',
      authorId: 'auteur-fictif',
      createdAt: '2026-12-01T10:00:00Z',
      rejectionReason: 'Motif fictif',
    })
    const result = projectionText([item], '2026-12-22')
    expect(result).toContain('Rencontre\nBienvenue à tous.')
    expect(result).toContain('à 15:00 · Salle 2')
    expect(result).toContain('Pour : Les familles')
    expect(result).not.toContain(item.contact)
    expect(result).not.toContain(item.link)
    expect(result).not.toContain(item.authorId)
    expect(result).not.toContain(item.createdAt)
    expect(result).not.toContain(item.rejectionReason)
    expect(result.indexOf('Salle 2')).toBeLessThan(result.indexOf('Pour :'))
  })
})

describe('synthèse de diffusion', () => {
  const items = [
    announcement({ title: 'Dimanche', startDate: '2026-12-27' }),
    announcement({ title: 'Longue', startDate: '2026-11-01', endDate: '2027-01-03', channels: ['culte', 'site'] }),
    announcement({ title: 'Lundi', endDate: '2026-12-21' }),
    announcement({ title: 'Ancienne', endDate: '2026-12-20' }),
    announcement({ title: 'Après', startDate: '2026-12-28', endDate: '2026-12-29' }),
    announcement({ title: 'En attente', status: 'pending' }),
    announcement({ title: 'Refusée', status: 'rejected' }),
  ]
  it('couvre les deux bornes, sans doublons ni données de contact, et sépare les attentes', () => {
    const { pending, count, text } = announcementDigest(items, '2026-12-21', '2026-12-27', '')
    expect(count).toBe(3)
    expect(pending.map((a) => a.title)).toEqual(['En attente'])
    expect(text.match(/Longue/g)).toHaveLength(1)
    expect(text).toContain('Culte, Site')
    expect(text).toContain('Lundi 21 décembre – Dimanche 27 décembre')
    expect(text.indexOf('Longue')).toBeLessThan(text.indexOf('\nDimanche\n'))
    for (const hidden of ['Contact fictif', 'https:', 'Refusée', 'En attente', 'Après', 'Ancienne']) expect(text).not.toContain(hidden)
  })
  it('filtre par jour et par support', () => {
    const day = announcementDigest(items, '2026-12-22', '2026-12-22', 'site')
    expect(day).toEqual({ pending: [], count: 1, text: 'Mardi 22 décembre · Site\nLongue\nBienvenue à tous.' })
  })
})
