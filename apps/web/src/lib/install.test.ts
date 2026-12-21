import { describe, expect, it, vi } from 'vitest'
import manifestText from '../../public/manifest.webmanifest?raw'
import swSource from '../../public/sw.js?raw'
import { phonePlatform } from './install'
import { entryScript } from './version'

describe('phonePlatform', () => {
  const of = (userAgent: string, maxTouchPoints = 0) => phonePlatform({ userAgent, maxTouchPoints })

  it('reconnaît iPhone, iPad et Android, pas un ordinateur', () => {
    expect(of('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)', 5)).toBe('ios')
    expect(of('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('ios')
    expect(of('Mozilla/5.0 (Linux; Android 16; Pixel 9)', 5)).toBe('android')
    expect(of('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBeNull()
    expect(of('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 10)).toBeNull()
  })
})

describe('entryScript', () => {
  it('lit le nom du script de la version, absent en développement', () => {
    expect(entryScript('<script type="module" crossorigin src="/assets/index-AbC1.js"></script>')).toBe('/assets/index-AbC1.js')
    expect(entryScript('<script type="module" src="/src/main.tsx"></script>')).toBeUndefined()
  })
})

describe('manifeste', () => {
  it('ouvre le portail et fournit les icônes demandées', () => {
    const manifest = JSON.parse(manifestText)
    expect(manifest).toMatchObject({ start_url: '/portal', display: 'standalone' })
    expect(manifest.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes} ${i.purpose}`)).toEqual(['192x192 any', '512x512 any', '512x512 maskable'])
  })
})

describe('service worker', () => {
  /** Runs sw.js with a fake browser and returns its fetch handler. */
  function load(network: () => Promise<unknown>) {
    const handlers: Record<string, (e: unknown) => void> = {}
    const self = { addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn), skipWaiting: vi.fn(), clients: { claim: vi.fn() } }
    const caches = { open: vi.fn(), match: vi.fn(async () => 'page hors ligne') }
    new Function('self', 'caches', 'fetch', swSource)(self, caches, network)
    const request = (path: string, mode = 'navigate', method = 'GET') => {
      const respondWith = vi.fn()
      handlers.fetch({ request: { url: `https://exemple.fr${path}`, mode, method }, respondWith })
      return respondWith.mock.calls[0]?.[0] as Promise<unknown> | undefined
    }
    return { request, caches }
  }

  it("n'intercepte jamais l'API, le temps réel ni les fichiers", () => {
    const { request } = load(async () => 'réseau')
    expect(request('/api/bootstrap', 'cors')).toBeUndefined()
    expect(request('/api/bootstrap')).toBeUndefined()
    expect(request('/socket.io/?EIO=4', 'websocket')).toBeUndefined()
    expect(request('/assets/index.js', 'no-cors')).toBeUndefined()
    expect(request('/portal', 'navigate', 'POST')).toBeUndefined()
  })

  it('sert toujours la page du réseau, sans la mettre en cache', async () => {
    const { request, caches } = load(async () => 'réseau')
    expect(await request('/portal')).toBe('réseau')
    expect(caches.open).not.toHaveBeenCalled()
    expect(caches.match).not.toHaveBeenCalled()
  })

  it('affiche la page « pas de connexion » quand le réseau manque', async () => {
    const { request } = load(() => Promise.reject(new TypeError('Failed to fetch')))
    expect(await request('/portal')).toBe('page hors ligne')
  })
})
