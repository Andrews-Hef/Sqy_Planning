export type TextEncoding = 'utf-8' | 'utf-16' | 'windows-1252'

/** UTF-16 without BOM: Western text then has a zero in most byte pairs, always on the same side. */
function guessUtf16(bytes: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  const n = Math.min(bytes.length, 2000) & ~1
  let even = 0
  let odd = 0
  for (let i = 0; i < n; i += 2) {
    if (bytes[i] === 0) even++
    if (bytes[i + 1] === 0) odd++
  }
  const most = n / 2 / 2
  if (n >= 4 && bytes.length % 2 === 0) {
    if (odd > most && even === 0) return 'utf-16le'
    if (even > most && odd === 0) return 'utf-16be'
  }
  return null
}

/**
 * Bytes → text, or null when it is not text. Same rules as `decodeCsv` in the API (no code is
 * shared between the two): UTF-8 with or without BOM, UTF-16, otherwise Windows-1252.
 */
export function decodeText(bytes: Uint8Array): { text: string; encoding: TextEncoding } | null {
  const read = (label: string, encoding: TextEncoding, fatal = false) => {
    // TextDecoder drops the BOM itself.
    const text = new TextDecoder(label, { fatal }).decode(bytes)
    return text.includes('\0') ? null : { text, encoding }
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return read('utf-16le', 'utf-16')
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return read('utf-16be', 'utf-16')
  const utf16 = guessUtf16(bytes)
  if (utf16) return read(utf16, 'utf-16')
  try {
    return read('utf-8', 'utf-8', true)
  } catch {
    return read('windows-1252', 'windows-1252')
  }
}
