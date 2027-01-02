import { describe, expect, it } from 'vitest'
import { formatChord, formatKey, keyError, keyChoices, parseChord, parseKey, pitch, transposeChord, type Notation } from './chords'

const key = (text: string) => parseKey(text)!
/** Transposes one chord written as text. */
const move = (chord: string, from: string, to: string, notation?: Notation) => formatChord(transposeChord(parseChord(chord)!, key(from), key(to)), notation)

describe('parseKey', () => {
  it.each([
    ['Sol', 'Sol'],
    [' ré ', 'Ré'],
    ['Re', 'Ré'],
    ['SOL', 'Sol'],
    ['Mib', 'Mi♭'],
    ['Mi♭', 'Mi♭'],
    ['si bémol', 'Si♭'],
    ['Fa dièse mineur', 'Fa#m'],
    ['La m', 'Lam'],
    ['Do majeur', 'Do'],
    ['DoM', 'Do'],
    ['Eb', 'Eb'],
    ['F♯m', 'F#m'],
    ['C major', 'C'],
  ])('lit « %s »', (text, expected) => expect(formatKey(key(text))).toBe(expected))

  it.each(['', 'Ré puis Mi', 'H', 'e', 'capo 2', 'l’été', 'Solo'])('ne devine rien pour « %s »', (text) => expect(parseKey(text)).toBeNull())
})

describe('keyChoices', () => {
  it('propose les douze tonalités du même mode', () => {
    expect(keyChoices(key('Sol')).map((k) => formatKey(k))).toEqual(['Do', 'Ré♭', 'Ré', 'Mi♭', 'Mi', 'Fa', 'Fa#', 'Sol', 'La♭', 'La', 'Si♭', 'Si'])
    expect(keyChoices(key('Am')).map((k) => formatKey(k))).toEqual(['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'])
  })

  it('garde l’écriture de la tonalité de départ', () => {
    expect(keyChoices(key('Sol♭')).map((k) => formatKey(k))).toContain('Sol♭')
    expect(keyChoices(key('Sol♭'))).toHaveLength(12)
  })
})

describe('parseChord', () => {
  it.each(['Do', 'Rém', 'Mi♭', 'Fa#', 'Sol7', 'Lam7', 'Simaj7', 'Dosus4', 'Rédim', 'Sol7sus4', 'Miadd9', 'Do6/9', 'Fa#m7b5', 'Do7(#9)', 'Sol/Si', 'Do7M', 'Sol+', 'Ré°', 'Lam(maj7)', 'C', 'Am', 'Ebmaj7', 'F#dim', 'Bsus2', 'Gadd9', 'G/B', 'D/F#', 'Bbm7/Ab'])(
    'lit « %s » et le réécrit à l’identique',
    (text) => expect(formatChord(parseChord(text)!)).toBe(text),
  )

  it('écrit la même chose dans l’autre notation', () => {
    expect(formatChord(parseChord('Mi♭m7/Sol♭')!, 'en')).toBe('Ebm7/Gb')
    expect(formatChord(parseChord('F#sus4')!, 'fr')).toBe('Fa#sus4')
    expect(formatChord(parseChord('Reb')!)).toBe('Ré♭')
  })

  it.each(['la', 'do', 'si', 'mi', 'a', 'Ami', 'Dos', 'Solo', 'Sire', 'Lac', 'Dominique', 'Famille', 'Misère', 'Silence', 'Lasse', 'Reste', 'Add', 'Be', 'Dame', 'Gloire', 'Amen', 'À', 'La,', 'La(gloire)', 'Sol/', '/Si', ''])(
    'ne prend pas « %s » pour un accord',
    (word) => expect(parseChord(word)).toBeNull(),
  )
})

describe('transposeChord', () => {
  it.each([
    ['Sol', 'Sol', 'La', 'La'],
    ['Do', 'Sol', 'La', 'Ré'],
    ['Sol/Si', 'Sol', 'Fa', 'Fa/La'],
    ['Ré/Fa#', 'Sol', 'Mi♭', 'Si♭/Ré'],
    ['Mim7', 'Sol', 'Mi', 'Do#m7'],
    ['Domaj7', 'Sol', 'Ré♭', 'Sol♭maj7'],
    ['G/B', 'G', 'A', 'A/C#'],
    ['Dsus4', 'G', 'F', 'Csus4'],
    ['F#dim', 'G', 'Eb', 'Ddim'],
    ['Cadd9', 'G', 'Bb', 'Ebadd9'],
  ])('%s de %s en %s donne %s', (chord, from, to, expected) => expect(move(chord, from, to)).toBe(expected))

  it('choisit dièses ou bémols selon la tonalité d’arrivée', () => {
    const degrees = ['Do', 'Rém', 'Mim', 'Fa', 'Sol', 'Lam', 'Sidim']
    const scale = (to: string) => degrees.map((c) => move(c, 'Do', to)).join(' ')
    expect(scale('La')).toBe('La Sim Do#m Ré Mi Fa#m Sol#dim')
    expect(scale('Mi')).toBe('Mi Fa#m Sol#m La Si Do#m Ré#dim')
    expect(scale('Fa')).toBe('Fa Solm Lam Si♭ Do Rém Midim')
    expect(scale('La♭')).toBe('La♭ Si♭m Dom Ré♭ Mi♭ Fam Soldim')
    expect(move('Rém', 'Lam', 'Dom')).toBe('Fam')
    expect(move('Fa', 'Lam', 'Dom')).toBe('La♭')
    expect(move('Mi/Sol#', 'Lam', 'Sim')).toBe('Fa#/La#')
  })

  it('garde le rôle des accords hors de la gamme', () => {
    expect(move('Si♭', 'Do', 'Sol')).toBe('Fa')
    expect(move('Mi/Sol#', 'Do', 'Fa')).toBe('La/Do#')
    expect(move('Do#dim', 'Do', 'Ré')).toBe('Ré#dim')
  })

  it('corrige une écriture qui ne va pas avec la tonalité d’arrivée', () => {
    expect(move('La#', 'Do', 'Fa')).toBe('Mi♭')
    expect(move('Mi/La♭', 'Do', 'Ré')).toBe('Fa#/La#')
  })

  it('évite Mi#, Si#, Do♭ et les doubles altérations', () => {
    expect(move('Sidim', 'Do', 'Fa#')).toBe('Fadim')
    expect(move('Fa', 'Do', 'Sol♭')).toBe('Si')
    for (const from of keyChoices(key('Do'))) {
      for (const to of keyChoices(key('Do'))) {
        for (let note = -6; note <= 10; note++) {
          expect(formatChord(transposeChord({ root: note, quality: '', bass: note, notation: 'fr' }, from, to))).toMatch(/^(Do|Ré|Mi|Fa|Sol|La|Si)[#♭]?\/(Do|Ré|Mi|Fa|Sol|La|Si)[#♭]?$/)
        }
      }
    }
  })

  it('transposer puis revenir redonne la même harmonie, dans toutes les tonalités', () => {
    const chords = ['Do', 'Rém7', 'Mi/Sol#', 'Fa#m7b5', 'Si♭maj7', 'La♭/Mi♭', 'Ré♭dim', 'Solsus4/Do'].map((c) => parseChord(c)!)
    for (const start of ['Do', 'Lam', 'Fa#', 'Ré♭', 'Mi♭m']) {
      for (const to of keyChoices(key(start))) {
        for (const chord of chords) {
          const there = transposeChord(chord, key(start), to)
          const back = transposeChord(there, to, key(start))
          const semitones = pitch(to.tonic) - pitch(key(start).tonic)
          expect((pitch(there.root) - pitch(chord.root) - semitones + 24) % 12).toBe(0)
          expect([pitch(back.root), back.quality, back.bass === undefined ? null : pitch(back.bass)]).toEqual([pitch(chord.root), chord.quality, chord.bass === undefined ? null : pitch(chord.bass)])
        }
      }
    }
  })
})

describe('keyError', () => {
  it('accepte une tonalité, rien, ou une ancienne valeur ; refuse le reste', () => {
    for (const key of ['', ' ', 'Sol', 'Mi♭', 'F#m', 'la mineur']) expect(keyError(key), key).toBeUndefined()
    expect(keyError('Xyz99')).toContain('non reconnue')
    expect(keyError('Xyz99', 'Xyz99')).toBeUndefined()
  })
})
