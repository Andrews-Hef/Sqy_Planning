import type { AuthResponse } from '@rassemble/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { saved } = vi.hoisted(() => {
  const saved = new Map<string, string>()
  const localStorage = {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => void saved.set(k, v),
    removeItem: (k: string) => void saved.delete(k),
  }
  vi.stubGlobal('window', { localStorage })
  return { saved }
})

import { api } from '../lib/api'
import { useAppStore } from './useAppStore'
import { adoptStoredSession, useAuthStore } from './useAuthStore'
import { useConnectionStore } from './useConnectionStore'

const auth = (n: number): AuthResponse => ({
  accessToken: `access-${n}`,
  refreshToken: `refresh-${n}`,
  user: { id: 'u1', email: 'lea@exemple.fr', role: 'member', personId: 'p1' },
})
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** Every request gets a 401 (expired access token), except the refresh, answered by `refresh`. */
function serve(refresh: () => Promise<Response>) {
  const fetchMock = vi.fn((url: string, init: RequestInit) => {
    if (url === '/api/auth/refresh') return refresh()
    const token = new Headers(init.headers).get('authorization')
    return Promise.resolve(token === 'Bearer access-2' ? json(200, { ok: true }) : json(401, { message: 'Session expirée' }))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}
const refreshCalls = (mock: ReturnType<typeof serve>) => mock.mock.calls.filter(([url]) => url === '/api/auth/refresh').length
const session = () => useAuthStore.getState().session

beforeEach(() => {
  useAuthStore.getState().setSession(auth(1))
  useConnectionStore.getState().setInterrupted(false)
})

describe('renouvellement de la session', () => {
  it('déconnecte sur un vrai refus (401), sans parler de coupure', async () => {
    serve(async () => json(401, { message: 'Session expirée, reconnectez-vous' }))
    await expect(api.bootstrap()).rejects.toThrow('Session expirée')
    expect(session()).toBeNull()
    expect(useConnectionStore.getState().interrupted).toBe(false)
  })

  it.each([
    ['une coupure réseau', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['un serveur qui redémarre (502 du proxy)', async () => new Response('', { status: 502 })],
    ['une panne de la base (500)', async () => json(500, { message: 'Erreur interne' })],
    ['la limite de débit (429)', async () => json(429, { message: 'Trop de tentatives.' })],
  ])('garde la session et signale la coupure sur %s', async (_, refresh) => {
    serve(refresh)
    await expect(api.bootstrap()).rejects.toThrow('Connexion interrompue')
    expect(session()?.refreshToken).toBe('refresh-1')
    expect(saved.get('rassemble-auth')).toContain('refresh-1')
    expect(useConnectionStore.getState().interrupted).toBe(true)
  })

  it('renouvelle une seule fois pour plusieurs requêtes, puis les rejoue', async () => {
    const mock = serve(async () => json(200, auth(2)))
    useConnectionStore.getState().setInterrupted(true)
    await Promise.all([api.bootstrap(), api.bootstrap(), api.bootstrap()])
    expect(refreshCalls(mock)).toBe(1)
    expect(session()?.accessToken).toBe('access-2')
    expect(useConnectionStore.getState().interrupted).toBe(false)
  })

  it('ne rétablit pas une session quittée pendant le renouvellement', async () => {
    let answer: (r: Response) => void = () => {}
    serve(() => new Promise((resolve) => (answer = resolve)))
    const pending = useAuthStore.getState().refresh()
    useAuthStore.getState().logout()
    answer(json(200, auth(2)))
    expect(await pending).toBe('ended')
    expect(session()).toBeNull()
  })
})

describe('plusieurs onglets', () => {
  /** What another tab leaves in localStorage. */
  const otherTab = (session: AuthResponse | null) => saved.set('rassemble-auth', JSON.stringify({ state: { session }, version: 0 }))
  const refreshToken = (init: RequestInit) => (JSON.parse(String(init.body)) as { refreshToken: string }).refreshToken

  it('renouvelle avec la session laissée par un changement de mot de passe', async () => {
    const mock = serve(async () => json(200, auth(2)))
    otherTab(auth(5))
    await api.bootstrap()
    expect(refreshToken(mock.mock.calls.find(([url]) => url === '/api/auth/refresh')![1])).toBe('refresh-5')
  })

  it('un refus n’efface pas la session arrivée entre-temps', async () => {
    serve(async () => {
      otherTab(auth(5))
      return json(401, { message: 'Session expirée' })
    })
    expect(await useAuthStore.getState().refresh()).toBe('refreshed')
    expect(session()?.refreshToken).toBe('refresh-5')
    expect(saved.get('rassemble-auth')).toContain('refresh-5')
  })

  it('un renouvellement ne rétablit pas une session fermée ailleurs', async () => {
    serve(async () => {
      otherTab(null)
      return json(200, auth(2))
    })
    expect(await useAuthStore.getState().refresh()).toBe('ended')
    expect(session()).toBeNull()
    expect(saved.get('rassemble-auth')).not.toContain('refresh')
  })

  it('ne rejoue pas une requête sous le nom d’une autre personne', async () => {
    const mock = serve(async () => json(200, auth(2)))
    otherTab({ ...auth(2), user: { ...auth(2).user, id: 'u2' } })
    await expect(api.bootstrap()).rejects.toThrow('Session expirée')
    expect(mock).toHaveBeenCalledTimes(1)
    expect(session()?.user.id).toBe('u2')
  })

  it('un stockage vidé déconnecte ; une session inchangée garde le même objet', () => {
    const before = session()
    adoptStoredSession()
    expect(session()).toBe(before)
    saved.clear()
    adoptStoredSession()
    expect(session()).toBeNull()
  })
})

describe('données affichées', () => {
  it('ignore une réponse arrivée après le changement de personne', async () => {
    let answer: (r: Response) => void = () => {}
    vi.stubGlobal('fetch', () => new Promise((resolve) => (answer = resolve)))
    const pending = useAppStore.getState().load()
    useAuthStore.getState().setSession({ ...auth(3), user: { ...auth(3).user, id: 'u2' } })
    useAppStore.getState().clear()
    answer(json(200, { people: [{ id: 'p1' }] }))
    await pending
    expect(useAppStore.getState()).toMatchObject({ status: 'idle', people: [] })
  })
})

describe('requête encore en vol après la déconnexion', () => {
  it('n’empêche pas de renouveler la session suivante', async () => {
    const mock = serve(async () => json(200, auth(2)))
    useAuthStore.getState().logout()
    expect(await useAuthStore.getState().refresh()).toBe('ended')
    useAuthStore.getState().setSession(auth(1))
    expect(await useAuthStore.getState().refresh()).toBe('refreshed')
    expect(refreshCalls(mock)).toBe(1)
  })
})

describe('requêtes sans réponse de l’API', () => {
  it('une coupure réseau garde la session et donne un message en français', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    await expect(api.bootstrap()).rejects.toThrow('Connexion interrompue')
    await expect(useAuthStore.getState().login('lea@exemple.fr', 'x')).rejects.toThrow('Connexion interrompue')
    expect(session()?.accessToken).toBe('access-1')
  })

  it('une erreur renvoyée par l’API n’est pas une coupure', async () => {
    vi.stubGlobal('fetch', async () => json(409, { message: ['Nom : 80 caractères au maximum.', 'Ville : texte attendu.'] }))
    await expect(api.bootstrap()).rejects.toMatchObject({ status: 409, message: 'Nom : 80 caractères au maximum. · Ville : texte attendu.' })
    expect(useConnectionStore.getState().interrupted).toBe(false)
  })
})
