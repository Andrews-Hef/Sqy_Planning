import type { Song } from '@rassemble/shared'
import { describe, expect, it, vi } from 'vitest'
import { decodeText } from '../../lib/textFile'
import { canSplitMore, checkImport, fitsInRequest, importPayload, MAX_FILE_BYTES, readSongFile, splitSong, titleFromFileName, toFileDraft } from './songImport'

// All lyrics below are invented for the tests.

const utf8 = (s: string) => new TextEncoder().encode(s)
const utf16 = (s: string, littleEndian: boolean) => {
  const bytes = new Uint8Array(s.length * 2)
  const view = new DataView(bytes.buffer)
  for (let i = 0; i < s.length; i++) view.setUint16(i * 2, s.charCodeAt(i), littleEndian)
  return bytes
}

describe('decodeText', () => {
  const text = 'Refrain\nÔ cœur léger, l’été\n'

  it('lit UTF-8 et UTF-16, avec ou sans BOM', () => {
    expect(decodeText(utf8(text))).toEqual({ text, encoding: 'utf-8' })
    expect(decodeText(utf8('\uFEFF' + text))).toEqual({ text, encoding: 'utf-8' })
    for (const littleEndian of [true, false]) {
      expect(decodeText(utf16('\uFEFF' + text, littleEndian))).toEqual({ text, encoding: 'utf-16' })
      expect(decodeText(utf16(text, littleEndian))).toEqual({ text, encoding: 'utf-16' })
    }
  })

  it('lit le Windows-1252, œ et apostrophe courbe compris', () => {
    // œ = 0x9C and ’ = 0x92 in Windows-1252.
    const bytes = Uint8Array.from([...text].map((c) => (c === 'œ' ? 0x9c : c === '’' ? 0x92 : c.charCodeAt(0))))
    expect(decodeText(bytes)).toEqual({ text, encoding: 'windows-1252' })
  })

  it('refuse un fichier binaire', () => {
    expect(decodeText(Uint8Array.from([0x50, 0x4b, 3, 4, 0, 0, 8, 0, 0, 0xff, 0xfe]))).toBeNull()
  })
})

describe('titleFromFileName', () => {
  it('retire l’extension et le numéro, sans abîmer un titre qui commence par un nombre', () => {
    expect(titleFromFileName('01 - Grâce du matin.txt')).toBe('Grâce du matin')
    expect(titleFromFileName('12. Joie.TXT')).toBe('Joie')
    expect(titleFromFileName('3_Joie_simple.txt')).toBe('Joie simple')
    expect(titleFromFileName('10 000 étoiles.txt')).toBe('10 000 étoiles')
    expect(titleFromFileName('7 jours.txt')).toBe('7 jours')
    expect(titleFromFileName('grâce-du-matin.txt')).toBe('Grâce du matin')
    expect(titleFromFileName('Peut-être.txt')).toBe('Peut-être')
    expect(titleFromFileName('E\u0301te\u0301.txt')).toBe('Été')
  })
})

describe('splitSong', () => {
  it('reconnaît les noms français et anglais', () => {
    expect(splitSong('Verse 1\nUn\n\nChorus\nDeux\n\nBridge\nTrois\n\nCouplet 2\nQuatre\n\nPont\nCinq').map((s) => [s.type, s.number])).toEqual([
      ['couplet', 1],
      ['refrain', undefined],
      ['pont', undefined],
      ['couplet', 2],
      ['pont', undefined],
    ])
  })

  it('garde les lignes vides d’une section nommée, ou les coupe à la demande', () => {
    const text = 'Refrain\nUn\n\n\nDeux\n\nPont\nTrois'
    expect(splitSong(text)).toEqual([
      { type: 'refrain', text: 'Un\n\n\nDeux' },
      { type: 'pont', text: 'Trois' },
    ])
    expect(splitSong(text, true).map((s) => s.text)).toEqual(['Un', 'Deux', 'Trois'])
    expect(canSplitMore(text)).toBe(true)
    expect(canSplitMore('Refrain\nUn\n\nPont\nTrois')).toBe(false)
  })

  it('découpe aux lignes vides sans aucun nom de section', () => {
    expect(splitSong('Un\nDeux\n\nTrois')).toEqual([
      { type: 'autre', text: 'Un\nDeux' },
      { type: 'autre', text: 'Trois' },
    ])
    expect(canSplitMore('Un\n\nDeux')).toBe(false)
  })
})

describe('toFileDraft', () => {
  it('signale les répétitions et les langues que les sections ne gardent pas', () => {
    expect(toFileDraft({ id: 'a', fileName: 'a.txt', encoding: 'utf-8', title: 'A', text: 'Refrain (x2)\r\nLa la\r\n\r\nPont\r\nLo lo' }).mentions).toEqual(['Refrain (x2)'])
  })
})

describe('readSongFile', () => {
  it('donne une erreur par fichier illisible', () => {
    expect(readSongFile('a.docx', utf8('x'))).toEqual({ error: 'Seuls les fichiers texte (.txt) sont acceptés.' })
    expect(readSongFile('a.txt', utf8(' \n '))).toEqual({ error: 'Le fichier est vide.' })
    expect(readSongFile('a.txt', new Uint8Array(0))).toEqual({ error: 'Le fichier est vide.' })
    expect(readSongFile('a.txt', new Uint8Array(MAX_FILE_BYTES + 1).fill(65))).toEqual({ error: 'Le fichier dépasse 100 Ko.' })
    expect(readSongFile('a.txt', utf8('{\\rtf1 x}'))).toHaveProperty('error')
    expect(readSongFile('a.txt', Uint8Array.from([1, 0, 0, 0, 5]))).toEqual({ error: 'Ce fichier n’est pas un fichier texte lisible.' })
  })
})

describe('checkImport', () => {
  const library = [{ id: '1', title: 'Grâce du matin' }] as Song[]
  const sections = [{ type: 'refrain' as const, text: 'La la' }]
  const run = (...songs: { title: string; include?: boolean; sections?: typeof sections }[]) => checkImport(songs.map((s, i) => ({ id: `f${i}`, sections, ...s })), library)

  it('ignore par défaut les doublons de la bibliothèque et des autres fichiers', () => {
    const r = run({ title: 'GRACE du matin' }, { title: 'Joie simple' }, { title: 'Joie simple !' })
    expect(r.map((c) => c.included)).toEqual([false, true, false])
    expect(r[0].duplicates).toEqual([{ title: 'Grâce du matin', inLibrary: true }])
    expect(r[2].duplicates).toEqual([{ title: 'Joie simple', inLibrary: false }])
  })

  it('suit le choix de l’admin, sauf en cas d’erreur', () => {
    expect(run({ title: 'Grâce du matin', include: true })[0].included).toBe(true)
    expect(run({ title: 'Nouveau', include: false })[0].included).toBe(false)
    expect(run({ title: ' ', include: true })[0]).toMatchObject({ errors: ['Le titre est obligatoire.'], included: false })
    expect(run({ title: 'Vide', sections: [] })[0].errors).toEqual(['Aucune parole trouvée.'])
  })

  it('ne relit pas toute la bibliothèque pour chaque fichier', () => {
    const songs = Array.from({ length: 500 }, (_, i) => ({ id: `s${i}`, title: `Chant ${i}` })) as Song[]
    const files = Array.from({ length: 100 }, (_, i) => ({ id: `f${i}`, title: `Fichier ${i}`, sections: [{ type: 'autre' as const, text: 'La la' }] }))
    const normalize = vi.spyOn(String.prototype, 'normalize')
    checkImport(files, songs)
    const calls = normalize.mock.calls.length
    normalize.mockRestore()
    expect(calls).toBeLessThan(1000)
  })

  it('compare aussi les titres écrits dans un autre alphabet', () => {
    expect(run({ title: 'نور' }, { title: 'سلام' }, { title: 'نور' }).map((c) => c.included)).toEqual([true, true, false])
  })
})

describe('importPayload', () => {
  const draft = (title: string, include?: boolean) => ({ ...toFileDraft({ id: title, fileName: `${title}.txt`, encoding: 'utf-8', text: 'Refrain\nLa la\n\nPont', title }), include })

  it('envoie seulement les chants retenus, sans les sections vides, et marque les doublons acceptés', () => {
    const drafts = [draft(' Joie '), draft('Paix', false), draft('Joie', true)]
    const sections = [{ type: 'refrain', text: 'La la' }]
    expect(importPayload(drafts, checkImport(drafts, []))).toEqual([
      { title: 'Joie', sections },
      { title: 'Joie', sections, allowDuplicate: true },
    ])
  })

  it('mesure la taille de l’envoi en octets', () => {
    const songs = (text: string) => ({ songs: [{ title: 'A', sections: [{ type: 'autre' as const, text }] }] })
    expect(fitsInRequest(songs('é'.repeat(1_000_000)))).toBe(true)
    expect(fitsInRequest(songs('é'.repeat(1_100_000)))).toBe(false)
  })
})
