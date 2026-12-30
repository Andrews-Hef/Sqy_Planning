import type { Song, SongImportInput, SongImportRequest, SongSection } from '@rassemble/shared'
import { decodeText, type TextEncoding } from '../../lib/textFile'
import { fromDraft, hasText, headingsWithLanguage, parseHeading, parseLyrics, titleSearch, toDraft, type DraftSection } from './songText'

export const MAX_FILES = 100
export const MAX_FILE_BYTES = 100 * 1024
/** The API accepts 2 MB of JSON for one import. */
const MAX_REQUEST_BYTES = 2 * 1024 * 1024
/** Same limits as the API. */
const MAX_TITLE = 200
const MAX_SECTIONS = 60
const MAX_SECTION_TEXT = 20_000

/**
 * Title from a file name: "03 - Grâce infinie.txt" → "Grâce infinie", "grâce-infinie.txt" → "Grâce infinie".
 * A leading number is removed only when a separator follows it ("10 000 étoiles" is kept).
 */
export function titleFromFileName(fileName: string): string {
  let title = fileName
    .normalize('NFC')
    .replace(/\.txt$/i, '')
    .trim()
    .replace(/^\d{1,3}\s*[-–—._)]\s*(?=\D)/, '')
    .replace(/_+/g, ' ')
  // All lower case with dashes and no space: the name given by "Télécharger les paroles".
  if (!title.includes(' ') && title.includes('-') && title === title.toLowerCase()) title = title.replace(/-+/g, ' ')
  title = title.replace(/\s+/g, ' ').trim()
  return title.charAt(0).toUpperCase() + title.slice(1)
}

/**
 * Sections of a file. When some have a heading, headings delimit them and their blank lines are
 * kept, unless `splitBlankLines`; without any heading, blank lines delimit the sections.
 */
export const splitSong = (text: string, splitBlankLines = false): SongSection[] => parseLyrics(text, { keepTitledBlocks: !splitBlankLines })

/** Whether `splitBlankLines` changes anything for this text. */
export const canSplitMore = (text: string) => text.split(/\r\n?|\n/).some((l) => parseHeading(l)) && splitSong(text).length !== splitSong(text, true).length

export type ReadSongFile = { error: string } | { title: string; text: string; encoding: TextEncoding }

export function readSongFile(fileName: string, bytes: Uint8Array): ReadSongFile {
  if (!/\.txt$/i.test(fileName)) return { error: 'Seuls les fichiers texte (.txt) sont acceptés.' }
  if (bytes.length > MAX_FILE_BYTES) return { error: `Le fichier dépasse ${MAX_FILE_BYTES / 1024} Ko.` }
  const decoded = decodeText(bytes)
  if (!decoded) return { error: 'Ce fichier n’est pas un fichier texte lisible.' }
  if (decoded.text.startsWith('{\\rtf')) return { error: 'Ce fichier est au format RTF : enregistrez-le en texte brut.' }
  // Vertical tab, form feed and Unicode separators are line breaks in some programs.
  const text = decoded.text.replace(/[\v\f\u2028\u2029]/g, '\n')
  if (!text.trim()) return { error: 'Le fichier est vide.' }
  return { title: titleFromFileName(fileName), text, encoding: decoded.encoding }
}

export interface ImportCandidate {
  id: string
  title: string
  sections: SongSection[]
  /** The admin's choice; undefined: imported unless it looks like a duplicate. */
  include?: boolean
}

export interface ImportCheck {
  errors: string[]
  /** Songs with the same or a close title, in the library or earlier in the list. */
  duplicates: { title: string; inLibrary: boolean }[]
  included: boolean
}

/** Checks every song of the import against the limits, the library and the files before it. */
export function checkImport(candidates: ImportCandidate[], library: Song[]): ImportCheck[] {
  const inLibrary = titleSearch(library)
  const earlier = titleSearch<{ id: string; title: string }>([])
  return candidates.map((c) => {
    const errors: string[] = []
    const kept = c.sections.filter(hasText)
    if (!c.title.trim()) errors.push('Le titre est obligatoire.')
    if (c.title.trim().length > MAX_TITLE) errors.push(`Le titre dépasse ${MAX_TITLE} caractères.`)
    if (!kept.length) errors.push('Aucune parole trouvée.')
    if (kept.length > MAX_SECTIONS) errors.push(`Un chant a au plus ${MAX_SECTIONS} sections (${kept.length} ici).`)
    if (kept.some((s) => s.text.length > MAX_SECTION_TEXT)) errors.push('Une section dépasse 20 000 caractères.')
    const duplicates = [
      ...inLibrary.like(c.title).map((s) => ({ title: s.title, inLibrary: true })),
      ...earlier.like(c.title).map((s) => ({ title: s.title, inLibrary: false })),
    ]
    if (!errors.length) earlier.add({ id: c.id, title: c.title })
    return { errors, duplicates, included: !errors.length && (c.include ?? !duplicates.length) }
  })
}

/** A file being checked by the admin. */
export interface FileDraft extends ImportCandidate {
  fileName: string
  encoding: TextEncoding
  /** Text of the file, to split it again. */
  text: string
  sections: DraftSection[]
  splitBlankLines: boolean
  canSplitMore: boolean
  /** Headings of the file whose "(x2)" or "(FR)" is not kept. */
  mentions: string[]
  /** Sections changed by hand: splitting again would lose the changes. */
  edited: boolean
}

export const toFileDraft = (file: Pick<FileDraft, 'id' | 'fileName' | 'encoding' | 'text' | 'title'>): FileDraft => ({
  ...file,
  sections: splitSong(file.text).map(toDraft),
  splitBlankLines: false,
  canSplitMore: canSplitMore(file.text),
  mentions: headingsWithLanguage(file.text),
  edited: false,
})

/** Songs to send: the included ones, duplicates being marked as accepted by the admin. */
export const importPayload = (drafts: FileDraft[], checks: ImportCheck[]): SongImportInput[] =>
  drafts.flatMap((d, i) =>
    checks[i].included ? { title: d.title.trim(), sections: d.sections.filter(hasText).map(fromDraft), ...(checks[i].duplicates.length > 0 && { allowDuplicate: true }) } : [],
  )

export const fitsInRequest = (request: SongImportRequest) => new TextEncoder().encode(JSON.stringify(request)).length <= MAX_REQUEST_BYTES
