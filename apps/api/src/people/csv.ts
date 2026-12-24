/**
 * Lecture et écriture de CSV, sans dépendance et sans effet de bord :
 * les fonctions ne lisent que leurs arguments, ce qui permet de les tester.
 */

export type CsvEncoding = 'utf-8' | 'windows-1252' | 'utf-16'
export type CsvDelimiter = ',' | ';' | '\t'

export class CsvError extends Error {}

/** UTF-16 without BOM: Western text then has a zero in most byte pairs, always on the same side. */
function guessUtf16(bytes: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  const n = Math.min(bytes.length, 2000) & ~1
  if (n < 4 || bytes.length % 2) return null
  let even = 0
  let odd = 0
  for (let i = 0; i < n; i += 2) {
    if (bytes[i] === 0) even++
    if (bytes[i + 1] === 0) odd++
  }
  if (odd > n / 4 && even === 0) return 'utf-16le'
  return even > n / 4 && odd === 0 ? 'utf-16be' : null
}

/**
 * Bytes → text. UTF-8 with or without BOM; anything that is not valid UTF-8 is
 * read as Windows-1252 (what Excel for Windows writes for "CSV (séparateur : point-virgule)").
 * UTF-16 ("Texte Unicode" in Excel) is recognised by its BOM, or by its zeros.
 */
export function decodeCsv(bytes: Uint8Array): { text: string; encoding: CsvEncoding } {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { text: new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(3)), encoding: 'utf-8' }
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(bytes.subarray(2)), encoding: 'utf-16' }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(bytes.subarray(2)), encoding: 'utf-16' }
  const utf16 = guessUtf16(bytes)
  if (utf16) return { text: new TextDecoder(utf16).decode(bytes), encoding: 'utf-16' }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' }
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'windows-1252' }
  }
}

/** On a tie, the first one: a comma is the most likely to be part of a title. */
const DELIMITERS: CsvDelimiter[] = ['\t', ';', ',']

/** The separator used by the header line, blank lines before it aside: the most frequent one outside quotes. */
function detectDelimiter(text: string): CsvDelimiter {
  const counts = { '\t': 0, ';': 0, ',': 0 }
  let quoted = false
  for (const ch of text.trimStart()) {
    if (ch === '"') quoted = !quoted
    else if (!quoted && (ch === '\n' || ch === '\r')) break
    else if (!quoted && ch in counts) counts[ch as CsvDelimiter]++
  }
  const most = Math.max(...Object.values(counts))
  return most ? DELIMITERS.find((d) => counts[d] === most)! : ','
}

/** First line "sep=;", which tells Excel the separator. A spreadsheet may have added empty cells after it. */
const SEP_LINE = /^"?sep=([^\r\n])"?[;,\t]*(?:\r\n|\r|\n|$)/i

/** The separator announced by the file, or else the one its titles use, and where the content starts. */
function readDelimiter(text: string): { delimiter: CsvDelimiter; start: number } {
  const announced = SEP_LINE.exec(text)
  if (!announced) return { delimiter: detectDelimiter(text), start: 0 }
  const delimiter = DELIMITERS.find((d) => d === announced[1])
  if (!delimiter) throw new CsvError(`Séparateur « ${announced[1]} » non reconnu : utilisez le point-virgule, la virgule ou la tabulation.`)
  return { delimiter, start: announced[0].length }
}

/**
 * RFC 4180 reader: quoted cells may hold the separator, line breaks and doubled
 * quotes (""). Accepts CRLF, LF or CR line endings. Blank lines and a first line "sep=;" are skipped.
 */
export function parseCsv(text: string): { delimiter: CsvDelimiter; rows: string[][]; lines: number[] } {
  const { delimiter, start } = readDelimiter(text)
  const rows: string[][] = []
  /** Line of the file where each row starts (1-based), for error messages. */
  const lines: number[] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  let line = start ? 2 : 1
  let rowLine = line
  let i = start

  const endRow = () => {
    row.push(cell)
    if (row.some((c) => c.trim() !== '')) {
      rows.push(row)
      lines.push(rowLine)
    }
    row = []
    cell = ''
  }

  while (i < text.length) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i += 2
          continue
        }
        quoted = false
      } else {
        if (ch === '\n' || (ch === '\r' && text[i + 1] !== '\n')) line++
        cell += ch
      }
      i++
      continue
    }
    if (ch === '"' && cell.trim() === '') {
      // Opening quote (spaces before it are dropped).
      cell = ''
      quoted = true
    } else if (ch === delimiter) {
      row.push(cell)
      cell = ''
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      endRow()
      line++
      rowLine = line
    } else {
      cell += ch
    }
    i++
  }
  if (quoted) throw new CsvError(`Guillemet non fermé à partir de la ligne ${rowLine}.`)
  endRow()
  return { delimiter, rows, lines }
}

/**
 * Spreadsheets run a cell starting with = + - @ (or a tab / carriage return)
 * as a formula. Prefix it with an apostrophe, which Excel and LibreOffice hide. A text that already
 * looks prefixed gets one more, so that `unneutralize` gives every value back.
 */
export function neutralize(value: string): string {
  return /^'*[=+\-@\t\r]/.test(value) ? `'${value}` : value
}

/** Reverse of `neutralize`, so "+33 6 …" comes back intact when the export is re-imported. */
export function unneutralize(value: string): string {
  return /^'+[=+\-@\t\r]/.test(value) ? value.slice(1) : value
}

/** One CSV document: `;` separated, every cell quoted and neutralised, CRLF, UTF-8 BOM for Excel. */
export function toCsv(rows: string[][]): string {
  const line = (cells: string[]) => cells.map((v) => `"${neutralize(v).replaceAll('"', '""')}"`).join(';')
  return '\uFEFF' + rows.map(line).join('\r\n') + '\r\n'
}
