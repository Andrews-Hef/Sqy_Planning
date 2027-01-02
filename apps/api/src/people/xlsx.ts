import { crc32, inflateRawSync } from 'node:zlib'
import { CsvError } from './csv'

/**
 * Reader for Excel files (.xlsx), without dependency: a ZIP of XML files. Only what an import needs: the
 * values of one sheet, as the spreadsheet shows them. Formulas are never computed: their last result is read.
 * Every size is bounded, as a small ZIP can hold a huge file.
 */

const DAMAGED = 'Ce fichier Excel est illisible ou abîmé. Ouvrez-le dans votre tableur, enregistrez-le de nouveau, puis réessayez.'
const NOT_XLSX = 'Ce fichier n’est pas un classeur Excel (.xlsx). Dans votre tableur, enregistrez-le au format Excel (.xlsx) ou CSV.'
const OLD_OR_LOCKED = 'Ancien fichier Excel (.xls), ou protégé par un mot de passe. Dans votre tableur, enregistrez-le au format Excel (.xlsx), sans mot de passe.'
const TOO_HEAVY = 'Ce classeur contient trop de données ou de mise en forme. Copiez le tableau seul dans un nouveau classeur, puis réessayez.'
const TOO_WIDE = 'Ce tableau a trop de colonnes. Gardez seulement celles à importer.'

/** Once decompressed, for all the files read. A sheet of 1,000 rows weighs about 1 MB. */
const MAX_XML_BYTES = 40 * 1024 * 1024
const MAX_COLUMNS = 300
/** No real tag is this long. */
const MAX_TAG = 20_000

const startsWith = (bytes: Uint8Array, signature: number[]) => signature.every((b, i) => bytes[i] === b)

/** True for a ZIP, so for an .xlsx. Says what to do with the older format, which nothing here reads. */
export function isWorkbook(bytes: Uint8Array): boolean {
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0])) throw new CsvError(OLD_OR_LOCKED)
  return startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])
}

/** The ZIP's list of files → a function that reads one, or null when it is not there. */
function openZip(bytes: Buffer): (name: string) => string | null {
  const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  if (end < 0) throw new CsvError(DAMAGED)
  const entries = new Map<string, number>()
  let at = bytes.readUInt32LE(end + 16)
  for (let n = bytes.readUInt16LE(end + 10); n > 0; n--) {
    if (bytes.readUInt32LE(at) !== 0x02014b50) throw new CsvError(DAMAGED)
    const nameLength = bytes.readUInt16LE(at + 28)
    entries.set(bytes.toString('utf8', at + 46, at + 46 + nameLength), at)
    at += 46 + nameLength + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32)
  }

  let left = MAX_XML_BYTES
  return (name) => {
    const entry = entries.get(name)
    if (entry === undefined) return null
    const method = bytes.readUInt16LE(entry + 10)
    const size = bytes.readUInt32LE(entry + 20)
    const local = bytes.readUInt32LE(entry + 42)
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28)
    const packed = bytes.subarray(start, start + size)
    if (bytes.readUInt16LE(entry + 8) & 1 || (method !== 0 && method !== 8)) throw new CsvError(DAMAGED)
    const content = method === 8 ? inflateRawSync(packed, { maxOutputLength: Math.max(left, 1) }) : packed
    if (crc32(content) !== bytes.readUInt32LE(entry + 16)) throw new CsvError(DAMAGED)
    left -= content.length
    return content.toString('utf8')
  }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const decodeXml = (s: string) =>
  s.includes('&')
    ? s.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w{1,4}));/gi, (raw, dec?: string, hex?: string, name?: string) => {
        if (name) return ENTITIES[name] ?? raw
        const code = dec ? Number(dec) : parseInt(hex!, 16)
        return code <= 0x10ffff ? String.fromCodePoint(code) : raw
      })
    : s

/** Excel writes the characters XML refuses as "_x000D_". */
const decodeText = (s: string) => s.replace(/_x([\da-f]{4})_/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))

interface Tag {
  /** Without its prefix. */
  name: string
  attributes: string
  opens: boolean
  closes: boolean
}

/** One pass over the XML: tags, and the text between them. No DTD, so no entity of its own. */
function* readXml(xml: string): Generator<Tag | string> {
  let i = 0
  while (i < xml.length) {
    if (xml[i] !== '<') {
      const next = xml.indexOf('<', i)
      const stop = next < 0 ? xml.length : next
      yield decodeXml(xml.slice(i, stop))
      i = stop
      continue
    }
    const skipTo = (mark: string) => {
      const found = xml.indexOf(mark, i)
      if (found < 0) throw new CsvError(DAMAGED)
      return found + mark.length
    }
    if (xml.startsWith('<?', i)) i = skipTo('?>')
    else if (xml.startsWith('<!--', i)) i = skipTo('-->')
    else if (xml.startsWith('<![CDATA[', i)) {
      const stop = skipTo(']]>')
      yield xml.slice(i + 9, stop - 3)
      i = stop
    } else if (xml[i + 1] === '!') throw new CsvError(DAMAGED)
    else {
      let quote = ''
      let j = i + 1
      for (; j < xml.length && (quote || xml[j] !== '>'); j++) {
        if (j - i > MAX_TAG) throw new CsvError(DAMAGED)
        if (quote ? xml[j] === quote : xml[j] === '"' || xml[j] === "'") quote = quote ? '' : xml[j]
      }
      if (j >= xml.length) throw new CsvError(DAMAGED)
      const closing = xml[i + 1] === '/'
      const single = xml[j - 1] === '/'
      const body = xml.slice(i + (closing ? 2 : 1), single ? j - 1 : j)
      const space = body.search(/\s/)
      const full = space < 0 ? body : body.slice(0, space)
      yield { name: full.slice(full.indexOf(':') + 1), attributes: space < 0 ? '' : body.slice(space), opens: !closing, closes: closing || single }
      i = j + 1
    }
  }
}

/** The value of an attribute, whatever its prefix when `name` starts with ":". */
function attribute(tag: Tag, name: string): string | undefined {
  for (const [, key, double, simple] of tag.attributes.matchAll(/\s([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))
    if (name.startsWith(':') ? key.endsWith(name) : key === name) return decodeXml(double ?? simple)
  return undefined
}

/** The opening tags of that name. */
function* tagsNamed(xml: string, name: string): Generator<Tag> {
  for (const token of readXml(xml)) if (typeof token !== 'string' && token.opens && token.name === name) yield token
}

/** The texts cells point to. A text in several styles is in several pieces; `rPh` is a pronunciation guide. */
function readSharedStrings(xml: string): string[] {
  const texts: string[] = []
  let text = ''
  let inText = false
  let inGuide = false
  for (const token of readXml(xml)) {
    if (typeof token === 'string') {
      if (inText && !inGuide) text += token
      continue
    }
    if (token.name === 't') inText = !token.closes
    else if (token.name === 'rPh') inGuide = !token.closes
    else if (token.name === 'si') {
      if (token.opens) text = ''
      if (token.closes) texts.push(decodeText(text))
    }
  }
  return texts
}

/** How a number must be shown: as a day, an hour, both, or with its leading zeros. */
interface NumberFormat {
  day: boolean
  time: boolean
  /** "00 00 00 00 00" shows 612345678 as a phone of 10 digits. */
  digits: number
}

/** Formats that every spreadsheet knows by number, and does not write in the file. */
const BUILT_IN: Record<number, string> = { 14: 'd/m/y', 15: 'd-m-y', 16: 'd-m', 17: 'm-y', 18: 'h:m', 19: 'h:m:s', 20: 'h:m', 21: 'h:m:s', 22: 'd/m/y h:m', 45: 'm:s', 46: 'h:m:s', 47: 'm:s' }

export function readNumberFormat(code: string): NumberFormat {
  const bare = code
    .split(';')[0]
    .replace(/"[^"]*"|\\.|_.|\*./g, '')
    .replace(/\[(h+|m+|s+)\]/gi, '$1')
    .replace(/\[[^\]]*\]|general|standard/gi, '')
  const time = /[hs]/i.test(bare)
  const day = /[dy]/i.test(bare) || (/m/i.test(bare) && !time)
  const places = bare.replace(/[\s-]/g, '')
  return { day, time, digits: !day && !time && /^0[0#]*$/.test(places) ? places.length : 0 }
}

/** The format of each cell style, by its position. */
function readStyles(xml: string): NumberFormat[] {
  const custom = new Map<number, string>()
  const formats: NumberFormat[] = []
  let inCells = false
  for (const token of readXml(xml)) {
    if (typeof token === 'string') continue
    if (token.name === 'cellXfs') inCells = !token.closes
    else if (token.name === 'numFmt' && token.opens) custom.set(Number(attribute(token, 'numFmtId')), attribute(token, 'formatCode') ?? '')
    else if (token.name === 'xf' && token.opens && inCells) {
      const id = Number(attribute(token, 'numFmtId') ?? 0)
      formats.push(readNumberFormat(custom.get(id) ?? BUILT_IN[id] ?? ''))
    }
  }
  return formats
}

const two = (n: number) => String(n).padStart(2, '0')

/** A number of the sheet, written as it is shown: "04/01/2027", "19:30", "0612345678". */
export function showNumber(raw: string, format: NumberFormat | undefined, from1904: boolean): string {
  const value = Number(raw)
  if (!Number.isFinite(value)) return raw
  if (format && (format.day || format.time) && value >= 0) {
    // Hours are fractions of a day, never exact: to the nearest second.
    const seconds = Math.round(value * 86_400)
    const rest = seconds % 86_400
    const clock = (s: number) => `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}${s % 60 ? `:${two(s % 60)}` : ''}`
    if (!format.day) return clock(seconds)
    const days = Math.floor(seconds / 86_400)
    // Excel counts a 29 February 1900 that never was: day 60. The days before it are off by one.
    const origin = from1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, days < 60 ? 31 : 30)
    const date = new Date(origin + days * 86_400_000)
    if ((days === 60 && !from1904) || Number.isNaN(date.getTime()) || date.getUTCFullYear() > 9999) return raw
    const shown = `${two(date.getUTCDate())}/${two(date.getUTCMonth() + 1)}/${date.getUTCFullYear()}`
    return format.time && rest ? `${shown} ${clock(rest)}` : shown
  }
  // 15 digits, as spreadsheets: 0.1 + 0.2 is 0.3.
  const plain = Number(value.toPrecision(15))
  return format?.digits && Number.isInteger(plain) && plain >= 0 ? String(plain).padStart(format.digits, '0') : String(plain)
}

/** "AB12" → 27. */
function columnOf(ref: string): number {
  let column = 0
  for (const ch of /^[A-Z]{1,3}/.exec(ref)?.[0] ?? '') column = column * 26 + ch.charCodeAt(0) - 64
  return column - 1
}

interface Shared {
  texts: string[]
  formats: NumberFormat[]
  from1904: boolean
}

/** Filled rows with their number in the sheet. Past `maxRows` they are only counted. */
function readSheet(xml: string, { texts, formats, from1904 }: Shared, maxRows: number): { rows: string[][]; lines: number[] } {
  const rows: string[][] = []
  const lines: number[] = []
  let row: string[] = []
  let line = 0
  let column = -1
  let type = 'n'
  let style = 0
  let value = ''
  let reading = false

  const shown = () => {
    if (type === 's') return texts[Number(value)] ?? ''
    if (type === 'inlineStr' || type === 'str') return decodeText(value)
    if (type === 'b') return value === '1' ? 'Oui' : 'Non'
    if (type === 'd') return value.slice(0, 10)
    return type === 'e' ? value : showNumber(value, formats[style], from1904)
  }

  for (const token of readXml(xml)) {
    if (typeof token === 'string') {
      if (reading) value += token
      continue
    }
    if (token.name === 'row') {
      if (token.opens) {
        const next = Number(attribute(token, 'r') ?? line + 1)
        // Each row makes the id of its fiche: two with the same number would be one.
        if (!Number.isInteger(next) || next <= line) throw new CsvError(DAMAGED)
        line = next
        row = []
        column = -1
      }
      if (token.closes && row.some((c) => c.trim())) {
        rows.push(rows.length > maxRows ? [] : Array.from(row, (c) => c ?? ''))
        lines.push(line)
      }
    } else if (token.name === 'c') {
      if (token.opens) {
        const ref = attribute(token, 'r')
        column = ref ? columnOf(ref) : column + 1
        type = attribute(token, 't') ?? 'n'
        style = Number(attribute(token, 's') ?? 0)
        value = ''
      }
      if (token.closes && value) {
        if (column >= MAX_COLUMNS) throw new CsvError(TOO_WIDE)
        row[column] = shown()
      }
    } else if (token.name === 'v' || token.name === 't') reading = !token.closes
    else if (token.name === 'sheetData' && token.closes) break
  }
  return { rows, lines }
}

/** "worksheets/sheet1.xml", from xl/, or "/xl/worksheets/sheet1.xml" → its name in the ZIP. */
const partName = (folder: string, target: string) => (target.startsWith('/') ? target.slice(1) : folder + target.replace(/^\.\//, ''))

function relations(xml: string, folder: string): { id: string; type: string; part: string }[] {
  return Array.from(tagsNamed(xml, 'Relationship'), (t) => ({ id: attribute(t, 'Id') ?? '', type: attribute(t, 'Type') ?? '', part: partName(folder, attribute(t, 'Target') ?? '') }))
}

export interface Workbook {
  /** Name of the sheet read: the first visible one that is not empty. */
  sheet: string
  /** Other visible sheets that hold something. */
  others: string[]
  rows: string[][]
  lines: number[]
}

function read(bytes: Buffer, maxRows: number): Workbook {
  const file = openZip(bytes)
  const main = relations(file('_rels/.rels') ?? '', '').find((r) => r.type.endsWith('/officeDocument'))?.part ?? 'xl/workbook.xml'
  const workbook = file(main)
  if (workbook === null) throw new CsvError(NOT_XLSX)
  const folder = main.slice(0, main.lastIndexOf('/') + 1)
  const parts = relations(file(`${folder}_rels/${main.slice(folder.length)}.rels`) ?? '', folder)
  const shared = (type: string) => file(parts.find((p) => p.type.endsWith(`/${type}`))?.part ?? '') ?? ''
  const properties = [...tagsNamed(workbook, 'workbookPr')][0]
  const settings: Shared = {
    texts: readSharedStrings(shared('sharedStrings')),
    formats: readStyles(shared('styles')),
    from1904: properties !== undefined && ['1', 'true'].includes(attribute(properties, 'date1904') ?? ''),
  }

  let first: Workbook | null = null
  for (const tag of tagsNamed(workbook, 'sheet')) {
    const part = parts.find((p) => p.id === attribute(tag, ':id'))
    // Hidden sheets hold lists for the others. A chart on its own sheet has no cell.
    if (!part?.type.endsWith('/worksheet') || (attribute(tag, 'state') ?? 'visible') !== 'visible') continue
    const xml = file(part.part)
    if (xml === null) throw new CsvError(DAMAGED)
    const name = attribute(tag, 'name') ?? ''
    const { rows, lines } = readSheet(xml, settings, first ? 0 : maxRows)
    if (!rows.length) continue
    if (first) first.others.push(name)
    else first = { sheet: name, others: [], rows, lines }
  }
  return first ?? { sheet: '', others: [], rows: [], lines: [] }
}

/** Throws CsvError with a French message, never with what the file holds. */
export function readXlsx(bytes: Buffer, maxRows: number): Workbook {
  try {
    return read(bytes, maxRows)
  } catch (err) {
    if (err instanceof CsvError) throw err
    throw new CsvError((err as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE' ? TOO_HEAVY : DAMAGED)
  }
}
