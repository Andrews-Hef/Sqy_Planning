import type { Announcement } from '@rassemble/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import type { State } from '../../store/state'
import { EMPTY } from '../../store/state'
import { useAppStore } from '../../store/useAppStore'
import { AnnouncementsPage } from './AnnouncementsPage'

const announcement = (id: string, patch: Partial<Announcement>) => ({ id, title: id, body: 'x', startDate: '2021-01-01', endDate: '2021-01-05', contact: 'Accueil', location: '', audience: '', link: '', channels: ['culte'], status: 'accepted', createdAt: '2021-01-01T10:00:00.000Z', ...patch }) as Announcement
// What React reads when it renders to a string.
const initial = useAppStore.getInitialState()
/** Label and count of each tab. */
const tabs = (history: State['history']) => {
  Object.assign(initial, { announcements: [announcement('à traiter', { status: 'pending' }), announcement('passée', {}), announcement('refusée', { status: 'rejected' })], history })
  const html = renderToStaticMarkup(<MemoryRouter><AnnouncementsPage /></MemoryRouter>)
  return [...html.matchAll(/<button[^>]*role="tab"[^>]*>(.*?)<\/button>/gs)].map((m) => m[1].replace(/<[^>]+>/g, ' ').trim().replace(/\s+/g, ' '))
}

afterEach(() => void Object.assign(initial, EMPTY, { history: {} }))

describe('onglets des annonces', () => {
  it('le nombre des passées et des refusées attend la liste entière', () => {
    expect(tabs({})).toEqual(['À traiter 1', 'En cours et à venir 0', 'Passées', 'Refusées'])
    expect(tabs({ announcements: 'ready' })).toEqual(['À traiter 1', 'En cours et à venir 0', 'Passées 1', 'Refusées 1'])
  })
})

describe('actions des annonces', () => {
  it('chaque bouton nomme son annonce', () => {
    Object.assign(initial, { announcements: [announcement('Repas', { status: 'pending' }), announcement('Sortie', { status: 'pending' })], history: {} })
    const html = renderToStaticMarkup(<MemoryRouter><AnnouncementsPage /></MemoryRouter>)
    const names = [...html.matchAll(/<button[^>]*aria-label="([^"]*(?:Repas|Sortie)[^"]*)"/g)].map((m) => m[1])
    expect(names).toEqual(['Repas', 'Sortie'].flatMap((title) => [`Accepter « ${title} »`, `Refuser « ${title} »`, `Corriger « ${title} »`, `Copier pour le culte : ${title}`, `Copier pour le site : ${title}`, `Supprimer « ${title} »`]))
  })
})
