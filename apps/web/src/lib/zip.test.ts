/// <reference types="node" />
import type { FullSong, PlanItem } from '@rassemble/shared'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createZip } from './zip'
import { planSongs } from '../modules/services/planLyrics'
import { readSongFile, splitSong } from '../modules/services/songImport'

// All lyrics below are invented for the tests.

const song = (id: string, title: string, sections: FullSong['sections']): FullSong => ({ id, title, author: '', key: '', ccli: '', link: '', links: [], sections, arrangements: [] })
const item = (songId: string): PlanItem => ({ id: crypto.randomUUID(), kind: 'song', title: '', durationMin: 4, songId })

const matin = song('a', 'Où va l’été ?', [
  { type: 'couplet', number: 1, text: 'Ô matin léger\nÇà et là, un cœur\n\nDeuxième diapositive' },
  { type: 'refrain', text: 'Noël, « joie » !' },
  { type: 'autre', text: 'Parlé doucement' },
])

describe('createZip', () => {
  it('écrit une archive relue par unzip, et les paroles réimportées sont identiques', () => {
    const plan = { items: [item('a'), item('b'), item('a')] }
    const library = [matin, song('b', 'Sans paroles', [])]
    const files = planSongs(plan, library, library)!.flatMap((s) => s.file ?? [])
    const zip = createZip(files.map((f) => ({ name: f.name, data: new TextEncoder().encode(f.text) })), new Date(2026, 11, 27, 10, 30, 20))
    const dir = mkdtempSync(join(tmpdir(), 'rassemble-zip-'))
    try {
      const path = join(dir, 'paroles.zip')
      writeFileSync(path, zip)
      expect(execFileSync('unzip', ['-t', path], { encoding: 'utf8' })).toContain('No errors detected')
      execFileSync('unzip', ['-q', path, '-d', join(dir, 'out')])
      // macOS may give accents back in decomposed form.
      expect(readdirSync(join(dir, 'out')).map((n) => n.normalize('NFC')).sort()).toEqual(files.map((f) => f.name))
      for (const f of files) {
        const content = readFileSync(join(dir, 'out', f.name))
        expect(content.toString('utf8')).toBe(f.text)
        const read = readSongFile(f.name, new Uint8Array(content))
        if ('error' in read) throw new Error(read.error)
        expect(read.title).toBe('Où va l’été')
        expect(splitSong(read.text)).toEqual(matin.sections)
      }
      // The names are stored in UTF-8 and flagged as such.
      const bytes = Buffer.from(zip)
      expect(bytes.readUInt16LE(6) & 0x0800).toBe(0x0800)
      expect(bytes.includes(Buffer.from('01 - Où va l’été.txt'))).toBe(true)
    } finally {
      rmSync(dir, { recursive: true })
    }
  })
})
