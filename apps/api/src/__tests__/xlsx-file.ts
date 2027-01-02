import { crc32, deflateRawSync } from 'node:zlib'

const u16 = (n: number) => Buffer.from([n & 255, n >> 8])
const u32 = (n: number) => {
  const b = Buffer.alloc(4)
  b.writeUInt32LE(n)
  return b
}

/** A compressed ZIP, as spreadsheets write them. */
export function zip(files: Record<string, string>): Buffer {
  const content: Buffer[] = []
  const directory: Buffer[] = []
  let offset = 0
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text)
    const packed = deflateRawSync(data)
    const common = Buffer.concat([u16(20), u16(0), u16(8), u32(0), u32(crc32(data)), u32(packed.length), u32(data.length), u16(Buffer.byteLength(name)), u16(0)])
    const local = Buffer.concat([u32(0x04034b50), common, Buffer.from(name), packed])
    content.push(local)
    directory.push(Buffer.concat([u32(0x02014b50), u16(20), common, u16(0), u16(0), u16(0), u32(0), u32(offset), Buffer.from(name)]))
    offset += local.length
  }
  const list = Buffer.concat(directory)
  return Buffer.concat([...content, list, u32(0x06054b50), u16(0), u16(0), u16(directory.length), u16(directory.length), u32(list.length), u32(offset), u16(0)])
}

export const escapeXml = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;')

interface Sheet {
  name: string
  /** The <row> tags. */
  rows: string
  state?: string
}

/** A workbook. `formats`: the number format of each cell style, from style 1. `texts`: the <si> of shared texts. */
export function workbook(sheets: Sheet[], { formats = [], texts = [], date1904 = false }: { formats?: (string | number)[]; texts?: string[]; date1904?: boolean } = {}): Buffer {
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  const type = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  const relations = (list: [string, string, string][]) =>
    `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([id, t, target]) => `<Relationship Id="${id}" Type="${type}/${t}" Target="${target}"/>`).join('')}</Relationships>`
  return zip({
    '_rels/.rels': relations([['rId1', 'officeDocument', 'xl/workbook.xml']]),
    'xl/workbook.xml': `${head}<workbook xmlns="${main}" xmlns:r="${type}"><workbookPr${date1904 ? ' date1904="1"' : ''}/><sheets>${sheets.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}"${s.state ? ` state="${s.state}"` : ''} r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': relations([...sheets.map((_, i): [string, string, string] => [`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`]), ['rId90', 'styles', 'styles.xml'], ['rId91', 'sharedStrings', '/xl/sharedStrings.xml']]),
    'xl/styles.xml': `${head}<styleSheet xmlns="${main}"><numFmts>${formats.map((f, i) => (typeof f === 'string' ? `<numFmt numFmtId="${164 + i}" formatCode="${escapeXml(f).replaceAll('"', '&quot;')}"/>` : '')).join('')}</numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/>${formats.map((f, i) => `<xf numFmtId="${typeof f === 'string' ? 164 + i : f}"/>`).join('')}</cellXfs></styleSheet>`,
    'xl/sharedStrings.xml': `${head}<sst xmlns="${main}">${texts.join('')}</sst>`,
    ...Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, `${head}<worksheet xmlns="${main}"><sheetData>${s.rows}</sheetData></worksheet>`])),
  })
}

/** Rows of plain texts, from row 1. */
export const textRows = (rows: string[][]) =>
  rows.map((cells) => `<row>${cells.map((c) => (c ? `<c t="inlineStr"><is><t>${escapeXml(c)}</t></is></c>` : '<c/>')).join('')}</row>`).join('')
