import type { Arrangement, Song } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { arrangementLabel, dayKeys, isWebLink, patchSong, playedAs, withArrangements } from './songArrangements'

const arrangement = (id: string, key: string): Arrangement => ({ id, name: id, key, link: `https://exemple.fr/${id}`, chart: '' })
const song: Song = { id: 's', title: 'Chant inventé', author: '', ccli: '', sections: [], key: 'Sol', link: 'https://exemple.fr/a', arrangements: [arrangement('a', 'Sol'), arrangement('b', 'Mi')] }

describe('playedAs', () => {
  it('suit l’arrangement par défaut, sauf choix pour ce jour-là', () => {
    expect(playedAs({}, song)).toEqual({ arrangement: song.arrangements[0], key: 'Sol' })
    expect(playedAs({ arrangementId: 'b' }, song)).toEqual({ arrangement: song.arrangements[1], key: 'Mi' })
    expect(playedAs({ arrangementId: 'b', songKey: 'Fa' }, song).key).toBe('Fa')
  })

  it('reste utilisable si l’arrangement ou le chant n’existe plus', () => {
    expect(playedAs({ arrangementId: 'zz', songKey: 'Mi' }, song)).toEqual({ arrangement: song.arrangements[0], key: 'Mi' })
    expect(playedAs({ songKey: 'Mi' })).toEqual({ arrangement: undefined, key: 'Mi' })
    expect(playedAs({}).key).toBe('')
  })
})

describe('modification d’un chant', () => {
  it('range la tonalité et le lien dans l’arrangement par défaut', () => {
    const next = patchSong(song, { key: 'La', title: 'Autre' })
    expect(next).toMatchObject({ title: 'Autre', key: 'La', arrangements: [{ id: 'a', key: 'La', link: 'https://exemple.fr/a' }, { id: 'b', key: 'Mi' }] })
    expect(withArrangements(next, [song.arrangements[1]])).toMatchObject({ key: 'Mi', link: 'https://exemple.fr/b' })
  })
})

describe('affichage', () => {
  it('propose les tonalités du même mode et garde le choix en cours', () => {
    expect(dayKeys('Sol')).toHaveLength(12)
    expect(dayKeys('F#m')).toContain('Am')
    expect(dayKeys('Ré puis Mi')).toHaveLength(24)
    expect(dayKeys('Sol', 'Ré puis Mi')[0]).toBe('Ré puis Mi')
    expect(dayKeys('Sol', 'La')).toHaveLength(12)
  })

  it('résume un arrangement et reconnaît un lien web', () => {
    expect(arrangementLabel({ name: 'Acoustique', key: 'Sol', tempo: 72 })).toBe('Acoustique · Sol · 72 bpm')
    expect(arrangementLabel({ name: 'Principal', key: '' })).toBe('Principal')
    expect([isWebLink('http://exemple.fr/a'), isWebLink('javascript:alert(1)'), isWebLink('')]).toEqual([true, false, false])
  })
})
