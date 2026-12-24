import type { Song, SongSection, SongSectionType } from '@rassemble/shared'

/** Section types in the order offered in the form. */
export const SECTION_TYPES: { value: SongSectionType; label: string }[] = [
  { value: 'couplet', label: 'Couplet' },
  { value: 'pre-refrain', label: 'Pré-refrain' },
  { value: 'refrain', label: 'Refrain' },
  { value: 'pont', label: 'Pont' },
  { value: 'intro', label: 'Intro' },
  { value: 'fin', label: 'Fin' },
  { value: 'autre', label: 'Autre' },
]

const LABELS = Object.fromEntries(SECTION_TYPES.map((t) => [t.value, t.label])) as Record<SongSectionType, string>

/** "Couplet 2", "Refrain". */
export const sectionLabel = (s: Pick<SongSection, 'type' | 'number'>) => (s.number ? `${LABELS[s.type]} ${s.number}` : LABELS[s.type])

/** A section being edited: `key` only identifies it in the list (not saved). */
export type DraftSection = SongSection & { key: string }

export const toDraft = (s: SongSection): DraftSection => ({ ...s, key: crypto.randomUUID() })
export const fromDraft = ({ type, number, text }: DraftSection): SongSection => ({ type, ...(number && { number }), text })

export const hasText = (s: Pick<SongSection, 'text'>) => s.text.trim() !== ''

/** False for songs saved before sections existed and never filled in. */
export const hasLyrics = (song: Pick<Song, 'sections'>) => song.sections.some(hasText)

/** Lower case, no accents (œ → oe), punctuation turned into single spaces. Letters of every alphabet are kept. */
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** Words that announce a section, after `fold`. */
const HEADINGS: [RegExp, SongSectionType][] = [
  [/^(couplet|strophe|verse)$/, 'couplet'],
  [/^(pre ?refrain|pre ?chorus)$/, 'pre-refrain'],
  [/^(refrain|chorus|choeur)$/, 'refrain'],
  [/^(pont|bridge)$/, 'pont'],
  [/^intro$/, 'intro'],
  [/^(fin|final|outro|coda|ending)$/, 'fin'],
  // Written by songToText for sections without a known type.
  [/^autre$/, 'autre'],
]

/**
 * Reads a line such as "Refrain", "Couplet 2 :", "[Pont]" or "PRÉ-REFRAIN".
 * Returns null for any other line (lyrics).
 */
export function parseHeading(line: string): Pick<SongSection, 'type' | 'number'> | null {
  const raw = line.trim()
  if (!raw || raw.length > 30) return null
  const m = /^(.*?)(?:\s*(\d{1,2}))?$/.exec(fold(raw))
  if (!m) return null
  const word = m[1].trim()
  const found = HEADINGS.find(([re]) => re.test(word))
  if (!found) return null
  const n = m[2] ? Number(m[2]) : 0
  return { type: found[1], ...(n > 0 && { number: n }) }
}

/**
 * Splits pasted lyrics into sections, for the user to check before saving.
 * - A blank line (or several) ends a section.
 * - A heading line ("Refrain", "Couplet 2 :", "[Pont]") starts a section of that type, whether the
 *   text follows on the next line or after a blank line.
 * - A heading with no text after it ("Refrain" again, to repeat it) copies the text of the last
 *   section of the same type and number, if there is one; otherwise its text stays empty. Sections
 *   announced by the same word come first: with two languages, "Refrain" does not repeat "Chorus".
 * - Text without a heading becomes "autre": nothing is guessed.
 * Each line keeps its text; only spaces at the end of lines are removed.
 *
 * With `keepTitledBlocks`, a section that has a heading runs until the next heading: its blank
 * lines are kept instead of ending it. Text before the first heading is still split.
 */
export function parseLyrics(pasted: string, { keepTitledBlocks = false } = {}): SongSection[] {
  const out: SongSection[] = []
  /** Word that announced each section of `out`. */
  const words: (string | undefined)[] = []
  let heading: (Pick<SongSection, 'type' | 'number'> & { word: string }) | null = null
  let body: string[] = []

  const add = (text: string) => {
    const { word, ...section } = heading ?? { type: 'autre' as const, word: undefined }
    out.push({ ...section, text })
    words.push(word)
    heading = null
  }

  const flush = () => {
    if (!body.length) return
    add(body.join('\n').trimEnd())
    body = []
  }
  /** A heading that received no text: repeat the previous section of the same kind. */
  const closeEmptyHeading = () => {
    if (!heading) return
    const { type, number, word } = heading
    const isSame = (s: SongSection) => s.type === type && s.number === number
    const previous = out.findLast((s, i) => isSame(s) && words[i] === word) ?? out.findLast(isSame)
    add(previous?.text ?? '')
  }

  for (const raw of pasted.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd()
    if (line.trim() === '') {
      if (keepTitledBlocks && heading && body.length) body.push('')
      else flush()
      continue
    }
    const h = parseHeading(line)
    if (h) {
      flush()
      closeEmptyHeading()
      heading = { ...h, word: fold(line).replace(/\s*\d+$/, '') }
    } else body.push(line)
  }
  flush()
  closeEmptyHeading()
  return out
}

/** Plain text: each section's name, then its text, with a blank line between sections. */
export function songToText(song: Pick<Song, 'sections'>): string {
  return song.sections
    .filter(hasText)
    .map((s) => `${sectionLabel(s)}\n${s.text.replace(/\r\n?/g, '\n').replace(/\s+$/, '')}`)
    .join('\n\n')
}

/** "grace-infinie.txt": letters (accents kept), digits and dashes. */
export function lyricsFileName(title: string): string {
  const base = title
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
  return `${base || 'chant'}.txt`
}

type Titled = Pick<Song, 'id' | 'title'>

/** Two folded titles: same words, or one contained in the other (from 5 characters). */
function isClose(a: string, b: string) {
  if (!a || !b) return false
  const [short, long] = a.length < b.length ? [a, b] : [b, a]
  return a === b || (short.length >= 5 && ` ${long} `.includes(` ${short} `))
}

/** To look for many titles among the same songs: each of them is folded only once. */
export function titleSearch<T extends Titled>(songs: T[]) {
  const known = songs.map((song) => ({ song, key: fold(song.title) }))
  return {
    add: (song: T) => void known.push({ song, key: fold(song.title) }),
    /** Songs whose title is close to `title` once accents, case and punctuation are ignored. */
    like: (title: string): T[] => {
      const key = fold(title)
      return known.filter((k) => isClose(k.key, key)).map((k) => k.song)
    },
  }
}

export const similarTitles = <T extends Titled>(title: string, songs: T[], exceptId?: string): T[] => titleSearch(songs.filter((s) => s.id !== exceptId)).like(title)
