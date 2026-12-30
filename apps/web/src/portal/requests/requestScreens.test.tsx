import type { AssignedPart, RequestDesk } from '@rassemble/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { MyRequests } from './MyRequests'
import { RequestInbox } from './RequestInbox'

// The server rendering of zustand reads the initial state: the interruption is given here.
const connection = vi.hoisted(() => ({ interrupted: false }))
vi.mock('../../store/useConnectionStore', () => ({
  useConnectionStore: Object.assign((select: (s: typeof connection) => unknown) => select(connection), { getState: () => connection, subscribe: () => () => {} }),
}))

const at = '2026-01-01T00:00:00Z'
const part: AssignedPart = {
  id: 'p', departmentId: 'd', departmentName: 'Diaconat', questions: ['Quoi ?'], answers: ['Salle'], state: 'pending', revision: 2, blocked: false,
  title: 'Repas', circuitName: 'Rencontre', authorName: 'Camille', createdAt: at,
  history: [{ at, action: 'submit', text: '' }, { at, action: 'clarify', text: 'Quand ?', by: 'Ana Test' }, { at, action: 'reply', text: 'Mardi' }],
}
const desk: RequestDesk = { revision: 1, departments: [], circuits: [], receives: [{ id: 'd', name: 'Diaconat' }], mine: [], inbox: [part] }
const inbox = (value: RequestDesk) => renderToStaticMarkup(<MemoryRouter><RequestInbox desk={value} /></MemoryRouter>)

it('la boîte de réception nomme qui a répondu pour le département', () => {
  expect(inbox(desk)).toContain('Précisions demandées · Ana Test')
})

it('pendant une coupure, la boîte ne prétend pas être vide', () => {
  connection.interrupted = true
  const html = inbox({ ...desk, inbox: [] })
  connection.interrupted = false
  expect(html).toContain('Connexion interrompue')
  expect(html).not.toContain('Aucun volet')
  expect(inbox({ ...desk, inbox: [] })).toContain('Aucun volet à traiter.')
})

it('sans demande en cours, les demandes terminées restent accessibles', () => {
  const html = renderToStaticMarkup(<MemoryRouter><MyRequests desk={desk} onCompose={() => {}} /></MemoryRouter>)
  expect(html).toContain('aucune demande en cours')
  expect(html).toContain('Voir mes demandes terminées')
})
