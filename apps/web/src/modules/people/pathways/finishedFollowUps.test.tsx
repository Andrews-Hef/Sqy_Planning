import type { HistoryScope, Pathway, PathwayFollowUp, Person } from '@rassemble/shared'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { State } from '../../../store/state'
import { EMPTY } from '../../../store/state'
import { useAppStore } from '../../../store/useAppStore'
import { PathwaySteps } from './PathwaySteps'
import { PersonPathwaysCard } from './PersonPathwaysCard'

vi.mock('./PlacementModal', () => ({ PlacementModal: () => null }))

const person = { id: 'p', firstName: 'Alix', lastName: 'Essai' } as Person
const pathway: Pathway = { id: 'v', name: 'Accueil inventé', steps: [{ id: 'e', name: 'Contact' }] }
const going: PathwayFollowUp = { id: 'a', pathwayId: 'v', personId: 'p', stepId: 'e', enteredAt: '2026-01-02T10:00:00.000Z', events: [] }
const over: PathwayFollowUp = { ...going, id: 'b', outcome: 'completed', endedAt: '2026-01-03T10:00:00.000Z' }
// What React reads when it renders to a string.
const initial = useAppStore.getInitialState()
const render = (ui: ReactNode, pathwayFollowUps: PathwayFollowUp[], history: State['history'] = {}) => {
  Object.assign(initial, { people: [person], pathways: [pathway], pathwayFollowUps, history })
  return renderToStaticMarkup(<MemoryRouter>{ui}</MemoryRouter>)
}

afterEach(() => void Object.assign(initial, EMPTY, { history: {} }))

describe('suivis finis, lus à la demande', () => {
  const scope: HistoryScope = 'pathways/v'

  it('page d’un parcours : les suivis en cours tout de suite, les finis une fois lus', () => {
    const waiting = render(<PathwaySteps pathway={pathway} />, [going, over])
    expect(waiting).toContain('1 personne suivie')
    expect(waiting).toContain('Chargement')
    expect(waiting).not.toContain('Terminés ou arrêtés (')
    expect(render(<PathwaySteps pathway={pathway} />, [going, over], { [scope]: 'ready' })).toContain('Terminés ou arrêtés (1)')
    expect(render(<PathwaySteps pathway={pathway} />, [going], { [scope]: 'ready' })).not.toContain('Terminés')
    const failed = render(<PathwaySteps pathway={pathway} />, [going], { [scope]: { error: 'Panne d’essai.' } })
    expect(failed).toContain('Panne d’essai.')
    expect(failed).toContain('Réessayer')
  })

  it('fiche : jamais « Aucun parcours suivi » avant d’avoir lu les suivis finis', () => {
    const card = (history: { ready: boolean; error?: string }) => <PersonPathwaysCard person={person} history={{ error: undefined, retry: () => {}, ...history }} />
    expect(render(card({ ready: false }), [])).toContain('Chargement')
    expect(render(card({ ready: false }), [])).not.toContain('Aucun parcours suivi')
    expect(render(card({ ready: true }), [])).toContain('Aucun parcours suivi')
    expect(render(card({ ready: false, error: 'Panne d’essai.' }), [going])).toMatch(/Accueil inventé.*Panne d’essai\..*Réessayer/s)
    expect(render(card({ ready: true }), [going, over]).match(/<li /g)).toHaveLength(2)
  })
})
