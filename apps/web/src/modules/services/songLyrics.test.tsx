import type { FullSong, HistoryScope, Plan, SongLyrics } from '@rassemble/shared'
import type { FormEvent, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import { EMPTY, type State } from '../../store/state'
import { useAppStore } from '../../store/useAppStore'
import { PlanLyricsModal } from './PlanLyricsModal'
import { SongForm, SongSheet } from './SongsPage'
import { useSongLyrics } from './useSongLyrics'

// All lyrics below are invented for the tests.

/** The form just rendered: these tests have no DOM to submit it from. */
const rendered = vi.hoisted(() => ({ submit: undefined as undefined | ((e: FormEvent) => Promise<void>) }))
vi.mock('react/jsx-dev-runtime', async (load) => {
  const real = await load<typeof import('react/jsx-dev-runtime')>()
  const jsxDEV: typeof real.jsxDEV = (type, props, ...rest) => {
    if (type === 'form') rendered.submit = (props as { onSubmit: typeof rendered.submit }).onSubmit
    return real.jsxDEV(type, props, ...rest)
  }
  return { ...real, jsxDEV }
})
vi.mock('../../components/ui/Modal', () => ({ Modal: ({ open, children, footer }: { open: boolean; children: ReactNode; footer?: ReactNode }) => (open ? <>{children}{footer}</> : null) }))

const nothing = () => undefined
const sections: FullSong['sections'] = [{ type: 'couplet', number: 1, text: 'Lampe au bord du chemin' }]
const { sections: _sections, ...song }: FullSong = { id: 'a', title: 'Aube inventée', author: '', key: '', ccli: '', link: '', links: [], hasLyrics: true, sections, arrangements: [{ id: 'a-1', name: 'Principal', key: '', link: '', chart: '' }] }
// What React reads when it renders to a string.
const initial = useAppStore.getInitialState()
const render = (ui: ReactNode, history: State['history'], songLyrics: SongLyrics[]) => {
  Object.assign(initial, { songs: [song], songLyrics, history })
  return renderToStaticMarkup(<MemoryRouter>{ui}</MemoryRouter>)
}
/** Whether the last button with this text can be used: the arrangements have their own above. */
const enabled = (html: string, label: string) => {
  const button = [...html.matchAll(/<button[^>]*>.*?<\/button>/gs)].map((m) => m[0]).findLast((b) => b.includes(label))!
  return !/^<button[^>]*\sdisabled=""/.test(button)
}

beforeEach(() => vi.stubGlobal('document', { activeElement: null }))
afterEach(() => {
  Object.assign(initial, EMPTY, { history: {} })
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('fiche d’un chant', () => {
  const past = { ready: true, stale: false, error: undefined, retry: nothing }
  const Sheet = () => <SongSheet song={song} uses={[]} history={past} lyrics={useSongLyrics('a')} onEdit={nothing} />
  const sheet = (state: State['history'][HistoryScope], lyrics: SongLyrics[]) => render(<Sheet />, { 'songs/a': state }, lyrics)

  it.each<[string, State['history'][HistoryScope], SongLyrics[], RegExp]>([
    ['en cours de lecture', undefined, [], /Chargement/],
    ['en cours de lecture, avec celles d’une ouverture précédente', undefined, [{ id: 'a', sections }], /Chargement/],
    ['en panne', { error: 'Panne d’essai.' }, [], /Panne d’essai\..*Réessayer/s],
    ['lues, mais pas celles de ce chant', 'ready', [], /Des paroles manquent.*Réessayer/s],
  ])('paroles %s : ni « Paroles manquantes », ni formulaire, ni fichier', (_, state, lyrics, shown) => {
    const html = sheet(state, lyrics)
    expect(html).toMatch(shown)
    expect(html).not.toContain('Paroles manquantes')
    expect(html).not.toContain('Lampe')
    expect(enabled(html, 'Modifier')).toBe(false)
    expect(enabled(html, 'Télécharger les paroles')).toBe(false)
  })

  it('paroles lues : affichées, à modifier et à télécharger ; un chant sans paroles le dit et se modifie', () => {
    const html = sheet('ready', [{ id: 'a', sections }])
    expect(html).toContain('Lampe au bord du chemin')
    expect([enabled(html, 'Modifier'), enabled(html, 'Télécharger les paroles')]).toEqual([true, true])
    const bare = sheet('ready', [{ id: 'a', sections: [] }])
    expect(bare).toContain('Paroles manquantes')
    expect([enabled(bare, 'Modifier'), enabled(bare, 'Télécharger les paroles')]).toEqual([true, false])
  })
})

describe('formulaire d’un chant', () => {
  const sent = (live: Partial<typeof song>, history: State['history'], lyrics: SongLyrics[]) => {
    const update = vi.spyOn(api.songs, 'update').mockReturnValue(new Promise<never>(nothing))
    const html = render(<SongForm song={{ ...song, ...live }} opened={{ ...song, sections }} songs={[]} uses={[]} onDone={nothing} />, history, lyrics)
    expect(html).toContain('Lampe au bord du chemin')
    void rendered.submit!({ preventDefault: nothing } as FormEvent)
    return update.mock.calls[0].at(-1)
  }

  it('enregistré tel quel, il n’envoie aucune parole, même si celles du store sont parties ou ont changé', () => {
    expect(sent({}, { 'songs/a': 'ready' }, [{ id: 'a', sections }])).toEqual({ previous: {} })
    expect(sent({}, {}, [])).toEqual({ previous: {} })
    expect(sent({ hasLyrics: false }, { 'songs/a': { error: 'Panne d’essai.' } }, [{ id: 'a', sections: [] }])).toEqual({ previous: {} })
  })
})

describe('paroles d’un plan', () => {
  const plan = { id: 'p', serviceTypeId: 't', title: 'Culte', date: '2027-01-03T09:30:00.000Z', moment: 'morning', assignments: [], items: [{ id: 'i', kind: 'song', title: 'x', durationMin: 3, songId: 'a' }] } as Plan
  const modal = (state: State['history'][HistoryScope], lyrics: SongLyrics[], shown = plan) => render(<PlanLyricsModal open plan={shown} onClose={nothing} />, { 'plans/p/songs': state }, lyrics)

  it('aucun téléchargement tant qu’il en manque', () => {
    for (const [state, shown] of [[undefined, 'Chargement'], [{ error: 'Panne d’essai.' }, 'Réessayer'], ['ready', 'Des paroles manquent']] as const) {
      const html = modal(state, [])
      expect(html).toContain(shown)
      expect(enabled(html, 'Télécharger')).toBe(false)
    }
  })

  it('lues, le fichier est proposé ; un déroulé sans chant le dit', () => {
    const html = modal('ready', [{ id: 'a', sections }])
    expect(html).toContain('01 - Aube inventée.txt')
    expect(enabled(html, 'Télécharger 1 fichier')).toBe(true)
    expect(modal('ready', [], { ...plan, items: [] })).toContain('ne contient aucun chant')
  })
})
