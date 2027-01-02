import type { Account, Person } from '@rassemble/shared'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterAll, beforeEach, expect, it } from 'vitest'
import { AccessCard } from '../modules/people/AccessCard'
import { MyDataCard } from '../portal/MyDataCard'
import { PortalGive } from '../portal/PortalGive'
import { RequestDeskPage } from '../portal/RequestDeskPage'
import { EMPTY } from '../store/state'
import { useAppStore } from '../store/useAppStore'
import { useViewAsStore, type View } from '../store/useViewAsStore'
import { ViewAsBanner } from './ViewAsBanner'

const view: View = { accessToken: 'vue', endsAt: Date.now() + 1000, name: 'Marc Exemple', user: { id: 'u2', email: 'marc@exemple.fr', role: 'member', personId: 'p2', viewedBy: 'u1' } }
const marc = { id: 'p2', firstName: 'Marc', lastName: 'Exemple', status: 'membre' } as Person
const html = (page: ReactNode) => renderToStaticMarkup(<MemoryRouter>{page}</MemoryRouter>)

// The server render reads the initial state of the stores.
const setView = (value: View | null) => Object.assign(useViewAsStore.getInitialState(), { view: value })
const setAccount = (change: Partial<Account>) =>
  Object.assign(useAppStore.getInitialState(), EMPTY, { organization: { ...EMPTY.organization, donationUrl: 'https://exemple.fr/don' }, currentUserId: 'p2', people: [marc], accounts: [{ id: 'u2', personId: 'p2', email: 'marc@exemple.fr', role: 'member', status: 'active', ...change } as Account] })

beforeEach(() => {
  setView(null)
  setAccount({})
})
afterAll(() => void setView(null))

it('le bandeau nomme la personne, dit que rien ne se modifie, et se quitte', () => {
  expect(html(<ViewAsBanner />)).toBe('')
  setView(view)
  const banner = html(<ViewAsBanner />)
  expect(banner).toContain('Vous voyez l’application comme <b>Marc Exemple</b> · lecture seule')
  expect(banner).toMatch(/<button[^>]*>Quitter<\/button>/)
})

it.each([
  ['Mes dons', <PortalGive key="give" />],
  ['Demandes', <RequestDeskPage key="desk" />],
  ['Mes données', <MyDataCard key="data" />],
])('%s : dit que c’est masqué, seulement dans ce mode', (_, page) => {
  setView(view)
  expect(html(page)).toContain('Masqué dans ce mode')
  setView(null)
  expect(html(page)).not.toContain('Masqué dans ce mode')
})

it('« Voir comme » : pour un membre qui a accepté son invitation, seulement', () => {
  const card = () => html(<AccessCard person={marc} tasksReady />)
  expect(card()).toContain('Voir comme')
  setAccount({ status: 'invited' as Account['status'] })
  expect(card()).not.toContain('Voir comme')
  setAccount({ role: 'admin' })
  expect(card()).not.toContain('Voir comme')
})
