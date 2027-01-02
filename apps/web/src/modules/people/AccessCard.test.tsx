import type { Account, Person } from '@rassemble/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import { EMPTY } from '../../store/state'
import { useAppStore } from '../../store/useAppStore'
import { AccessCard } from './AccessCard'

const marc = { id: 'p', firstName: 'Marc', lastName: 'Exemple', status: 'membre' } as Person

/** The server render reads the initial state of the store. */
function card(account?: Partial<Account>) {
  Object.assign(useAppStore.getInitialState(), EMPTY, {
    accessRoles: [
      { id: 'a', name: 'Liturgie', permissions: ['planning', 'songs'] },
      { id: 'b', name: 'Secrétariat', permissions: ['people'] },
    ],
    accounts: account ? [{ id: 'u', personId: 'p', email: 'marc@exemple.fr', role: 'member', status: 'active', ...account }] : [],
  })
  return renderToStaticMarkup(<MemoryRouter><AccessCard person={marc} tasksReady /></MemoryRouter>)
}
const chosen = (html: string) => html.match(/<option value="(\w+)" selected/)?.[1]

it('propose les trois niveaux, à la création comme ensuite', () => {
  for (const html of [card(), card({})]) {
    expect(chosen(html)).toBe('member')
    for (const level of ['member', 'delegated', 'admin']) expect(html).toContain(`value="${level}"`)
  }
  expect(chosen(card({ role: 'admin' }))).toBe('admin')
})

it('montre les responsabilités et leurs droits, même avant que l’invitation soit acceptée', () => {
  const html = card({ status: 'invited', accessRoleIds: ['a', 'b'] })
  expect(chosen(html)).toBe('delegated')
  for (const text of ['Liturgie', 'Secrétariat', 'Modifier les responsabilités', 'Gérer les rôles', 'Invitation en attente']) expect(html).toContain(text)
  expect(card({})).not.toContain('Modifier les responsabilités')
})
