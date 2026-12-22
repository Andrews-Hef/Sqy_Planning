/**
 * Spreadsheets run a cell starting with = + - @ (or a tab / carriage return) as a formula:
 * prefix it with an apostrophe, one more when it already has some. Same rules as `toCsv` in the API (no code is shared between the two).
 */
const neutralize = (value: string) => (/^'*[=+\-@\t\r]/.test(value) ? `'${value}` : value)

/** One CSV document: `;` separated, every cell quoted and neutralised, CRLF. `downloadCsv` adds the BOM. */
export const toCsv = (rows: string[][]) =>
  rows.map((cells) => cells.map((v) => `"${neutralize(v).replaceAll('"', '""')}"`).join(';') + '\r\n').join('')
