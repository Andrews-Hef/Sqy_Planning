import type { ListChoice, ServiceType } from '@rassemble/shared'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MembershipBadge } from '../../components/ui/Badge'
import { ChoiceOptions } from '../../components/ui/ChoiceOptions'
import { EMPTY } from '../../store/state'
import { useAppStore } from '../../store/useAppStore'
import { PlanFormModal } from '../services/PlanFormModal'
import { ListChoicesCard } from './ListChoicesCard'

vi.mock('../../components/ui/Modal', () => ({ Modal: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? children : null) }))

const statuses: ListChoice[] = [
  { id: 'membre', name: 'Membre', color: 'blue', kept: 'Une règle en dépend.' },
  { id: 'ami', name: 'Ami de l’église', color: 'pink' },
]
// What React reads when it renders to a string.
const initial = useAppStore.getInitialState()
afterEach(() => void Object.assign(initial, EMPTY))

describe('carte « Listes déroulantes »', () => {
  const card = () => renderToStaticMarkup(<MemoryRouter><ListChoicesCard /></MemoryRouter>)
  const disabled = (html: string, label: string) => / disabled=""/.test(html.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`))![0])

  it('dit pourquoi un choix ne se retire pas, et ne bloque que ce bouton', () => {
    Object.assign(initial, { statuses })
    const html = card()
    expect(html).toContain('Ne se retire pas. Une règle en dépend.')
    expect(disabled(html, 'Retirer « Membre »')).toBe(true)
    expect(disabled(html, 'Modifier « Membre »')).toBe(false)
    expect(disabled(html, 'Retirer « Ami de l’église »')).toBe(false)
    expect([disabled(html, 'Monter « Membre »'), disabled(html, 'Descendre « Membre »')]).toEqual([true, false])
    expect(html).toContain('href="/services/setup"')
  })

  it('vingt choix : plus d’ajout, et l’écran le dit', () => {
    Object.assign(initial, { statuses: Array.from({ length: 20 }, (_, i) => ({ id: `${i}`, name: `n${i}`, color: 'blue' })) })
    const html = card()
    expect(disabled(html, 'Ajouter un choix')).toBe(true)
    expect(html).toContain('20 choix au plus par liste')
  })
})

describe('un choix à l’écran', () => {
  it('sans la liste des statuts, aucun statut inventé', () => {
    expect(renderToStaticMarkup(<MembershipBadge status="membre" />)).toBe('')
    Object.assign(initial, { statuses })
    expect(renderToStaticMarkup(<MembershipBadge status="ami" />)).toContain('Ami de l’église')
  })

  it('un choix retiré pendant la saisie reste visible', () => {
    expect(renderToStaticMarkup(<ChoiceOptions choices={statuses} value="parti" />)).toContain('<option value="parti">Choix retiré</option>')
    expect(renderToStaticMarkup(<ChoiceOptions choices={statuses} value="ami" />)).not.toContain('Choix retiré')
  })
})

it('« Nouveau plan » propose le premier type de la liste', () => {
  const type = (id: string): ServiceType => ({ id, name: `Type ${id}`, defaultTime: '10:00', category: 'culte', template: [] })
  Object.assign(initial, { serviceTypes: [type('b'), type('a')] })
  expect(renderToStaticMarkup(<PlanFormModal open onClose={() => {}} />)).toMatch(/<option value="b" selected="">/)
})
