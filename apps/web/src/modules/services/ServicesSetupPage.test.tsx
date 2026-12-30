import type { Permission, Plan, Team } from '@rassemble/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { EMPTY } from '../../store/state'
import { useAppStore } from '../../store/useAppStore'
import { ServicesSetupPage } from './ServicesSetupPage'

const team = (id: string): Team => ({ id, name: id, tag: id, positions: ['Son'], serviceTypeIds: [] })
const plan: Plan = {
  id: 'p', serviceTypeId: 't', title: 'Culte', date: '2027-01-03T09:30:00.000Z', moment: 'morning', items: [],
  assignments: [{ id: 'a', personId: 'x', teamId: 'Technique', position: 'Son', status: 'confirmed' }],
}
// What React reads when it renders to a string.
const initial = useAppStore.getInitialState()

/** Whether the button that deletes this team can be pressed. */
function canRemove(name: string, permissions: Permission[]) {
  Object.assign(initial, { history: { plans: 'ready' }, permissions, teams: [team('Technique'), team('Accueil')], plans: [plan] })
  const html = renderToStaticMarkup(<MemoryRouter><ServicesSetupPage /></MemoryRouter>)
  const button = html.match(new RegExp(`<button[^>]*aria-label="Supprimer ${name}"[^>]*>`))?.[0]
  expect(button).toBeDefined()
  return !/ disabled=""/.test(button!)
}

afterEach(() => void Object.assign(initial, EMPTY, { history: {} }))

describe('supprimer une équipe', () => {
  it('sans le droit sur le planning, seulement une équipe où personne n’est affecté', () => {
    expect(canRemove('Technique', ['teams'])).toBe(false)
    expect(canRemove('Accueil', ['teams'])).toBe(true)
    expect(canRemove('Technique', ['planning', 'teams'])).toBe(true)
  })
})
