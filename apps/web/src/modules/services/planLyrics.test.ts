import type { FullSong, PlanItem } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { crc32 } from '../../lib/zip'
import { planSongs, planZipName, safeFileTitle } from './planLyrics'

// All lyrics below are invented for the tests.

const song = (id: string, title: string, sections: FullSong['sections']): FullSong => ({ id, title, author: '', key: '', ccli: '', link: '', links: [], sections, arrangements: [] })
const item = (kind: PlanItem['kind'], title: string, songId?: string): PlanItem => ({ id: crypto.randomUUID(), kind, title, durationMin: 4, ...(songId && { songId }) })

const matin = song('a', 'Où va l’été ?', [
  { type: 'couplet', number: 1, text: 'Ô matin léger\nÇà et là, un cœur\n\nDeuxième diapositive' },
  { type: 'refrain', text: 'Noël, « joie » !' },
  { type: 'autre', text: 'Parlé doucement' },
])
const vide = song('b', 'Sans paroles', [])

describe('planSongs', () => {
  const plan = {
    items: [item('header', 'Louange'), item('song', 'Où va l’été ?', 'a'), item('item', 'Prière'), item('song', 'Sans paroles', 'b'), item('song', 'Titre libre'), item('song', 'Supprimé', 'zz'), item('song', 'Où va l’été ?', 'a')],
  }

  it('numérote les chants dans l’ordre, garde les deux positions d’un chant répété et signale les manques', () => {
    expect(planSongs(plan, [matin, vide], [matin, vide])!.map((s) => [s.position, s.file?.name, s.problem])).toEqual([
      [1, '01 - Où va l’été.txt', undefined],
      [2, undefined, 'no-lyrics'],
      [3, undefined, 'unlinked'],
      [4, undefined, 'unlinked'],
      [5, '05 - Où va l’été.txt', undefined],
    ])
  })

  it('ne rend rien tant que les paroles d’un chant relié n’ont pas été reçues, même s’il n’en a pas', () => {
    expect(planSongs(plan, [matin, vide], [])).toBeUndefined()
    expect(planSongs(plan, [matin, vide], [matin])).toBeUndefined()
    // Nothing to wait for: no song of this plan is in the library.
    expect(planSongs({ items: [item('song', 'Titre libre')] }, [matin], [])).toHaveLength(1)
  })

  it('élargit la numérotation au-delà de 99 chants', () => {
    const list = planSongs({ items: Array.from({ length: 100 }, () => item('song', 'x', 'a')) }, [matin], [matin])!
    expect(list[0].file?.name).toMatch(/^001 - /)
    expect(list[99].file?.name).toMatch(/^100 - /)
  })
})

describe('noms de fichiers', () => {
  it('retire ce que Mac ou Windows refuse et garde les accents composés', () => {
    expect(safeFileTitle('A/B \\ C: "D" <E> | F?*')).toBe('A-B - C D E - F')
    expect(safeFileTitle('E\u0301te\u0301')).toBe('Été')
    expect(safeFileTitle('Fin...  ')).toBe('Fin')
    expect(safeFileTitle('Un\ndeux\u202Etrois\u0007')).toBe('Un deuxtrois')
    expect(safeFileTitle(' ?? ')).toBe('Chant')
    expect([...safeFileTitle('é'.repeat(300))]).toHaveLength(80)
  })

  it('nomme l’archive avec la date et le titre du plan', () => {
    expect(planZipName({ title: 'Culte de Noël / matin', date: '2026-12-27T09:00:00Z' }, 'Europe/Paris')).toBe('paroles-2026-12-27-culte-de-noël-matin.zip')
    // Just after midnight at the church, still the day before in UTC.
    expect(planZipName({ title: 'Veillée', date: '2026-12-31T23:30:00Z' }, 'Europe/Paris')).toBe('paroles-2027-01-01-veillée.zip')
  })
})

describe('crc32', () => {
  it('donne la valeur de référence du CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })
})
