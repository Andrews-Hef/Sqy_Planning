/**
 * Reading and transposing chords and keys, in French (Do, Mi♭m, Sol/Si) and English (C, Ebm, G/B).
 *
 * A note is its place on the circle of fifths: Fa -1, Do 0, Sol 1… Si 5; a sharp adds 7, a flat
 * removes 7. Unlike a semitone count, it tells Fa# (6) from Sol♭ (-6), so moving every note by the
 * same number of fifths keeps each chord's role and gives the accidentals of the new key.
 */
export type Notation = 'fr' | 'en'

export interface Key {
  tonic: number
  minor: boolean
  notation: Notation
}

export interface Chord {
  root: number
  /** Everything between the root and the bass, kept as typed: "m7", "sus4", "maj7". */
  quality: string
  bass?: number
  notation: Notation
}

/** Natural notes from Fa, in fifths. */
const NAMES: Record<Notation, string[]> = {
  fr: ['Fa', 'Do', 'Sol', 'Ré', 'La', 'Mi', 'Si'],
  en: ['F', 'C', 'G', 'D', 'A', 'E', 'B'],
}
const FLAT: Record<Notation, string> = { fr: '♭', en: 'b' }

const mod = (n: number, m: number) => ((n % m) + m) % m

/** 0 (Do) to 11 (Si): equal for two spellings of the same sound. */
export const pitch = (note: number) => mod(note * 7, 12)

export function formatNote(note: number, notation: Notation): string {
  const accidentals = Math.floor((note + 1) / 7)
  return NAMES[notation][mod(note + 1, 7)] + (accidentals < 0 ? FLAT[notation] : '#').repeat(Math.abs(accidentals))
}

function readNote(name: string, accidental: string): { note: number; notation: Notation } {
  const lower = name.toLowerCase().replace('re', 'ré')
  const fr = NAMES.fr.findIndex((n) => n.toLowerCase() === lower)
  const natural = (fr >= 0 ? fr : NAMES.en.indexOf(name)) - 1
  const shift = /[#♯]/.test(accidental) ? 7 : /[b♭]/.test(accidental) ? -7 : 0
  return { note: natural + shift, notation: fr >= 0 ? 'fr' : 'en' }
}

// ── Keys ──

const FR_KEY = /^(do|ré|re|mi|fa|sol|la|si)([#♯b♭]?)\s*(m|min|mineur|maj|majeur)?$/i
const EN_KEY = /^([A-G])([#♯b♭]?)\s*(m|min|minor|M|maj|major)?$/

/** Reads "Sol", "Mi♭", "fa dièse mineur", "Bbm"… Null for any other text (the key is free text). */
export function parseKey(text: string): Key | null {
  const clean = text
    .normalize('NFC')
    .trim()
    .replace(/\s*(dièse|diese)/i, '#')
    .replace(/\s*(bémol|bemol)/i, 'b')
  const m = FR_KEY.exec(clean) ?? EN_KEY.exec(clean)
  if (!m) return null
  const { note, notation } = readNote(m[1], m[2])
  // "M" alone means major.
  return { tonic: note, minor: /^(m|min|mineur|minor)$/i.test(m[3] ?? '') && m[3] !== 'M', notation }
}

/** An old key that is not one, left as it is, does not block the other fields. */
export const keyError = (key: string, saved = '') =>
  key.trim() && key.trim() !== saved.trim() && !parseKey(key) ? 'Tonalité non reconnue. Écrivez par exemple Sol, Mi♭, F#m ou « La mineur ».' : undefined

export const formatKey = (key: Key, notation = key.notation) => formatNote(key.tonic, notation) + (key.minor ? 'm' : '')

/** Tonic of the major key with the same accidentals. */
const majorTonic = (key: Key) => (key.minor ? key.tonic - 3 : key.tonic)

/** The twelve keys of the same mode, from Do up, with their usual spelling (or `like`'s own for its pitch). */
export function keyChoices(like: Key): Key[] {
  // Major: Ré♭ (-5) to Fa# (6). Minor: Mi♭m (-3) to Sol#m (8).
  const lowest = like.minor ? -3 : -5
  return Array.from({ length: 12 }, (_, i) => ({ ...like, tonic: lowest + i }))
    .map((k) => (pitch(k.tonic) === pitch(like.tonic) ? like : k))
    .sort((a, b) => pitch(a.tonic) - pitch(b.tonic))
}

// ── Chords ──

const NOTE = '(Do|Ré|Re|Mi|Fa|Sol|La|Si|[A-G])([#♯b♭]?)'
const DEGREE = '[#♯b♭+-]?(?:6/9|11|13|[245679])M?'
const EXTENSION = `(?:maj|M|Δ|sus|add|no|dim|aug)?${DEGREE}`
const QUALITY = `((?:min|maj|m|M|dim|aug|sus|°|ø|Δ|\\+)?(?:${EXTENSION}|sus|alt|\\(${EXTENSION}(?:,${EXTENSION})*\\))*)`
const CHORD = new RegExp(`^${NOTE}${QUALITY}(?:/${NOTE})?$`)

/** Reads one chord. Case matters: "la", "mi" and "a" are words. */
export function parseChord(text: string): Chord | null {
  const m = CHORD.exec(text.normalize('NFC'))
  if (!m) return null
  const { note: root, notation } = readNote(m[1], m[2])
  return { root, quality: m[3], ...(m[4] && { bass: readNote(m[4], m[5]).note }), notation }
}

export const formatChord = (c: Chord, notation = c.notation) => formatNote(c.root, notation) + c.quality + (c.bass === undefined ? '' : `/${formatNote(c.bass, notation)}`)

/** Usual spellings go from Sol♭ (-6) to La# (10): Mi# is written Fa, Do♭ is written Si. */
const isUsual = (note: number) => note >= -6 && note <= 10

/** Spelling of the same sound closest to `center`, among the usual ones. */
const closest = (note: number, center: number) =>
  [note - 24, note - 12, note, note + 12, note + 24].filter(isUsual).reduce((a, b) => (Math.abs(b - center) < Math.abs(a - center) ? b : a))

/**
 * Moves a chord from one key to another. The spelling written by the author is kept when it makes
 * sense in the new key (Mi/Sol# in Do, Si♭ in Do); otherwise the new key decides.
 */
export function transposeChord(chord: Chord, from: Key, to: Key): Chord {
  const shift = to.tonic - from.tonic
  if (shift === 0) return chord
  const tonic = majorTonic(to)
  const moved = chord.root + shift
  const root = isUsual(moved) && moved >= tonic - 6 && moved <= tonic + 8 ? moved : closest(moved, tonic + 2)
  if (chord.bass === undefined) return { ...chord, root }
  // The bass belongs to the chord: Mi/Sol#, never Mi/La♭.
  const bass = chord.bass + shift
  return { ...chord, root, bass: isUsual(bass) && Math.abs(bass - root) <= 6 ? bass : closest(bass, root) }
}
