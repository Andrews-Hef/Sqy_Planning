import type { ApiKey } from '@rassemble/shared'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import { EMPTY } from '../../store/state'
import { useAppStore } from '../../store/useAppStore'
import { ApiKeyForm } from './ApiKeyForm'
import { addressOf } from './apiKeys'
import { ApiKeysCard } from './ApiKeysCard'

vi.mock('../../components/ui/Modal', () => ({ Modal: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? children : null) }))

const key: ApiKey = { id: 'k1', name: 'Site', contents: ['announcements', 'events'], prefix: 'rsb_abcdef', createdAt: '2027-01-02T10:00:00.000Z' }
// What React reads when it renders to a string.
const initial = useAppStore.getInitialState()
beforeEach(() => void vi.useFakeTimers({ now: new Date('2027-03-10T12:00:00Z') }))
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  Object.assign(initial, EMPTY)
  useAppStore.setState(EMPTY)
})

describe('carte « Clés d’accès »', () => {
  const card = (apiKeys: ApiKey[]) => {
    Object.assign(initial, { apiKeys })
    return renderToStaticMarkup(<ApiKeysCard />)
  }

  it('reconnaît une clé à son nom et à son début, et dit ce qu’elle ouvre', () => {
    const html = card([key])
    for (const text of ['Site', 'rsb_abcdef…', 'Événements à venir · Annonces du site', 'sans date de fin', 'Jamais utilisée', 'aria-label="Retirer la clé Site"']) expect(html).toContain(text)
  })

  it('le dernier jour, une clé n’est pas encore expirée', () => {
    expect(card([{ ...key, endDate: '2027-03-10' }])).not.toContain('Expirée')
    expect(card([{ ...key, endDate: '2027-03-09' }])).toContain('Expirée')
  })

  it('vingt clés : plus d’ajout, et l’écran le dit', () => {
    expect(card([key])).not.toContain('20 clés au plus')
    expect(card(Array.from({ length: 20 }, (_, i) => ({ ...key, id: `${i}` })))).toContain('20 clés au plus')
  })
})

it('le formulaire ne s’envoie pas vide, et prévient que les textes partent tels quels', () => {
  const html = renderToStaticMarkup(<ApiKeyForm onClose={() => {}} />)
  expect(html).toMatch(/<button type="submit"[^>]* disabled=""/)
  expect(html).toContain('partent tels qu’ils sont écrits')
})

it('l’adresse à lire', () => {
  expect(addressOf('events', 'https://rassemble.exemple.fr')).toBe('https://rassemble.exemple.fr/api/external/events')
})

it('la clé elle-même est rendue au formulaire, jamais gardée avec les données', async () => {
  vi.spyOn(api.apiKeys, 'create').mockResolvedValue({ apiKey: key, secret: 'rsb_secret' })
  vi.spyOn(api.apiKeys, 'remove').mockResolvedValue(undefined)
  const created = await useAppStore.getState().addApiKey({ name: 'Site', contents: ['events'] }, 'k1')
  expect(created.secret).toBe('rsb_secret')
  expect(useAppStore.getState().apiKeys).toEqual([key])
  expect(JSON.stringify(useAppStore.getState())).not.toContain('rsb_secret')
  await useAppStore.getState().removeApiKey('k1')
  expect(useAppStore.getState().apiKeys).toEqual([])
})
