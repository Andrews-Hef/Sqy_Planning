import type { Person, ViewAsSession } from '@rassemble/shared'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const { saved } = vi.hoisted(() => {
  const saved = new Map<string, string>()
  const localStorage = {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => void saved.set(k, v),
    removeItem: (k: string) => void saved.delete(k),
  }
  vi.stubGlobal('window', { localStorage, addEventListener: () => undefined })
  vi.stubGlobal('document', { addEventListener: () => undefined })
  return { saved }
})

import { api } from '../lib/api'
import { setupSession } from '../lib/session'
import { useAppStore } from './useAppStore'
import { adoptStoredSession, currentAccess, SESSION_KEY, useAuthStore } from './useAuthStore'
import { useViewAsStore } from './useViewAsStore'

const access: ViewAsSession = {
  accessToken: 'vue',
  expiresInMs: 30 * 60_000,
  user: { id: 'u2', email: 'marc@exemple.fr', role: 'member', personId: 'p2', viewedBy: 'u1' },
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
/** Answers every request, and keeps what was asked with which token. */
function serve(answer: (path: string) => Response | Promise<Response>) {
  const asked: string[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    asked.push(`${init.method} ${url} ${new Headers(init.headers).get('authorization')}`)
    return answer(url)
  })
  return asked
}
const view = () => useViewAsStore.getState().view
const people = () => useAppStore.getState().people
const fill = () => useAppStore.setState({ people: [{ id: 'p1' } as Person] })
setupSession()

beforeEach(() => {
  vi.useFakeTimers()
  useAuthStore.getState().setSession({ accessToken: 'admin', refreshToken: 'admin-r', user: { id: 'u1', email: 'lea@exemple.fr', role: 'admin', personId: 'p1' } })
  useViewAsStore.getState().leave()
})
afterEach(() => void vi.useRealTimers())

it('entre : données de l’administrateur vidées, requêtes au nom de la personne, session gardée telle quelle', async () => {
  const before = saved.get(SESSION_KEY)
  const asked = serve((url) => (url.endsWith('/view-as') ? json(200, access) : json(200, {})))
  fill()
  await useAppStore.getState().viewAs('u2', 'Marc Exemple')
  expect(people()).toEqual([])
  expect(currentAccess()?.user.id).toBe('u2')
  await api.bootstrap()
  expect(asked).toEqual(['POST /api/accounts/u2/view-as Bearer admin', 'GET /api/bootstrap Bearer vue'])
  // The other tabs read this storage: nothing has changed for them.
  expect(saved.get(SESSION_KEY)).toBe(before)
  expect([...saved.values()].join()).not.toContain('vue')
})

it('sort : données de la personne vidées, retour à la session de l’administrateur', () => {
  useViewAsStore.getState().start(access, 'Marc Exemple')
  fill()
  useViewAsStore.getState().leave()
  expect(people()).toEqual([])
  expect(currentAccess()?.accessToken).toBe('admin')
  expect(useViewAsStore.getState().notice).toBeNull()
})

it.each([
  ['le temps écoulé', 30 * 60_000, 'Le temps est écoulé'],
  ['un compte changé entre-temps', 60_000, 'Le compte de Marc Exemple ou le vôtre a changé'],
])('un refus de l’API après %s ramène à l’administrateur, sans rien renouveler', async (_, after, message) => {
  const asked = serve(() => json(401, { message: 'Fini' }))
  useViewAsStore.getState().start(access, 'Marc Exemple')
  vi.advanceTimersByTime(after)
  await expect(api.bootstrap()).rejects.toThrow('Fini')
  expect(asked).toEqual(['GET /api/bootstrap Bearer vue'])
  expect(view()).toBeNull()
  expect(useViewAsStore.getState().notice).toContain(message)
  expect(useAuthStore.getState().session?.accessToken).toBe('admin')
})

it('une écriture affiche le refus de l’API et garde le mode', async () => {
  serve(() => json(403, { message: 'Lecture seule : rien n’a été enregistré.' }))
  useViewAsStore.getState().start(access, 'Marc Exemple')
  await expect(api.accounts.remove('x')).rejects.toThrow('Lecture seule')
  expect(view()).not.toBeNull()
})

it.each([
  ['entrée', () => useViewAsStore.getState().start(access, 'Marc Exemple')],
  ['sortie', () => useViewAsStore.getState().leave()],
])('une réponse en route pendant l’%s n’arrive jamais chez l’autre', async (name, change) => {
  if (name === 'sortie') useViewAsStore.getState().start(access, 'Marc Exemple')
  let answer: (r: Response) => void = () => {}
  serve(() => new Promise((resolve) => (answer = resolve)))
  const reading = expect(api.bootstrap()).rejects.toThrow('Session expirée')
  change()
  answer(json(200, {}))
  await reading
})

it('une déconnexion dans un autre onglet met fin au mode', () => {
  useViewAsStore.getState().start(access, 'Marc Exemple')
  saved.set(SESSION_KEY, JSON.stringify({ state: { session: null }, version: 0 }))
  adoptStoredSession()
  expect(view()).toBeNull()
  expect(currentAccess()).toBeNull()
})
