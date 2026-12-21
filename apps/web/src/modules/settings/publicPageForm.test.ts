import type { Announcement, Organization, PublicPageSettings } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { changedSettings, cleanSettings, linkError, moveItem, previewPage } from './publicPageForm'

const settings: PublicPageSettings = { enabled: false, intro: '', schedule: '', showDonation: false, showAnnouncements: false, links: [] }
const organization: Organization = { name: 'Église test', city: 'Lyon', email: 'secret@exemple.fr', phone: '04', website: '', address: '1 rue X', donationUrl: 'https://pay.sumup.com/b2c/QEXEMPLE' }
const announcement: Announcement = {
  id: 'a1',
  title: 'Repas',
  body: 'Texte',
  startDate: '2026-12-20',
  endDate: '2026-12-24',
  contact: 'Chloé 06',
  location: '',
  audience: '',
  link: '',
  channels: ['site'],
  status: 'accepted',
  authorId: 'p1',
}

describe('cleanSettings', () => {
  it('retire les espaces et les lignes de lien vides', () => {
    const links = [{ label: ' Site ', url: ' https://exemple.fr ' }, { label: ' ', url: '' }]
    expect(cleanSettings({ ...settings, intro: ' Bonjour\n', links })).toEqual({ ...settings, intro: 'Bonjour', links: [{ label: 'Site', url: 'https://exemple.fr' }] })
  })
})

describe('linkError', () => {
  it('accepte une adresse https avec un nom, et une ligne vide', () => {
    expect(linkError({ label: 'Site', url: 'https://exemple.fr/a?b=1' })).toBeUndefined()
    expect(linkError({ label: '', url: '' })).toBeUndefined()
  })

  it('refuse les autres adresses et un nom manquant', () => {
    for (const url of ['', 'http://exemple.fr', 'javascript:alert(1)', 'exemple.fr', 'https://exemple.fr@autre.fr']) expect(linkError({ label: 'x', url }), url).toMatch('https://')
    expect(linkError({ label: ' ', url: 'https://exemple.fr' })).toMatch('nom')
  })
})

describe('moveItem', () => {
  it('monte ou descend un élément sans modifier la liste d’origine', () => {
    const items = ['a', 'b', 'c']
    expect(moveItem(items, 1, -1)).toEqual(['b', 'a', 'c'])
    expect(moveItem(items, 1, 1)).toEqual(['a', 'c', 'b'])
    expect(items).toEqual(['a', 'b', 'c'])
  })
})

describe('changedSettings', () => {
  it('ne garde que ce qui a changé', () => {
    expect(changedSettings(settings, { ...settings })).toEqual({})
    expect(changedSettings({ ...settings, enabled: true, links: [{ label: 'a', url: 'b' }] }, settings)).toEqual({ enabled: true, links: [{ label: 'a', url: 'b' }] })
  })
})

describe('previewPage', () => {
  it('ne montre ni le don ni les annonces sans leur option', () => {
    expect(previewPage(settings, organization, [announcement], '2026-12-21')).toEqual({ enabled: true, name: 'Église test', city: 'Lyon', address: '1 rue X', intro: '', schedule: '', links: [] })
  })

  it('avec les options, montre le don et les annonces du site en cours, sans contact', () => {
    const others: Announcement[] = [
      { ...announcement, title: 'Portail', channels: ['portail'] },
      { ...announcement, title: 'En attente', status: 'pending' },
      { ...announcement, title: 'Finie', endDate: '2026-12-20' },
    ]
    const page = previewPage({ ...settings, showDonation: true, showAnnouncements: true }, organization, [announcement, ...others], '2026-12-21')
    expect(page.donationUrl).toBe(organization.donationUrl)
    expect(page.announcements).toEqual([{ title: 'Repas', body: 'Texte', eventDate: undefined, eventTime: undefined, location: '', audience: '', link: '' }])
  })
})
