import type { RequestCircuit, RequestDesk } from '@rassemble/shared'
import { isValidElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { RequestCompose } from './RequestCompose'

type Props = { children?: ReactNode; placeholder?: string; onClick?: () => void; onChange?: (e: { target: { value: string } }) => void }

const screen = vi.hoisted(() => ({ renew: vi.fn(), acts: [] as ((props: Props) => boolean)[] }))
// Without a DOM: each press or typing happens as soon as its element is drawn, and React draws again.
vi.mock('react/jsx-dev-runtime', async (load) => {
  const real = await load<typeof import('react/jsx-dev-runtime')>()
  const jsxDEV: typeof real.jsxDEV = (type, props, ...rest) => {
    if (screen.acts[0]?.(props as Props)) screen.acts.shift()
    return real.jsxDEV(type, props, ...rest)
  }
  return { ...real, jsxDEV }
})
vi.mock('../../lib/useSave', () => ({ useSave: () => ({ saving: false, error: '', setError: () => {}, save: vi.fn(), renew: screen.renew }) }))
afterEach(() => screen.renew.mockClear())

const circuit = (id: string): RequestCircuit => ({ id, name: id, description: '', enabled: true, steps: [{ departmentId: 'd', questions: ['Quoi ?'], optional: false, requires: [] }] })
const desk: RequestDesk = { revision: 1, departments: [{ id: 'd', name: 'Diaconat', recipients: ['Ana'] }], circuits: [circuit('Repas'), circuit('Salle')], mine: [], inbox: [], receives: false }

const text = (node: ReactNode): string => (Array.isArray(node) ? node.map(text).join('') : isValidElement<Props>(node) ? text(node.props.children) : typeof node === 'string' ? node : '')
const press = (label: string) => (props: Props) => {
  if (!props.onClick || !text(props.children).trim().startsWith(label)) return false
  props.onClick()
  return true
}
const type = (value: string) => (props: Props) => {
  if (!props.onChange || props.placeholder !== 'Ex. Rencontre du groupe') return false
  props.onChange({ target: { value } })
  return true
}
const after = (...acts: typeof screen.acts) => {
  screen.acts = acts
  const html = renderToStaticMarkup(<MemoryRouter><RequestCompose desk={desk} onSent={() => {}} /></MemoryRouter>)
  expect(screen.acts).toEqual([])
  return html
}

it('corriger le texte garde l’identifiant de l’envoi : pas de demande en double après une réponse perdue', () => {
  expect(after(press('Repas'), type('Repas'), type('Repas partagé'))).toContain('Repas partagé')
  expect(after(press('Repas'), type('Repas'), press('Retour'), press('Repas'))).toContain('Obligatoire')
  expect(screen.renew).not.toHaveBeenCalled()
})

it('choisir un autre circuit commence un autre envoi', () => {
  after(press('Repas'), type('Repas'), press('Retour'), press('Salle'))
  expect(screen.renew).toHaveBeenCalledOnce()
})
