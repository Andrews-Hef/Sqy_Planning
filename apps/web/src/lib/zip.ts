/**
 * Minimal ZIP writer: files are stored without compression (lyrics weigh a few KB).
 * Pure function, no dependency.
 */

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c
})

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** Bit 11: file names are in UTF-8. */
const UTF8_NAMES = 0x0800
/** Version 2.0 of the format, stored method. */
const VERSION = 20
/** "Made on Unix": some versions of unzip otherwise ignore UTF8_NAMES and garble accents. */
const MADE_BY = (3 << 8) | VERSION
/** Unix mode of a regular file, rw-r--r--. */
const FILE_MODE = 0o100644

/** Archive holding `files` in the given order. Names must be unique. */
export function createZip(files: { name: string; data: Uint8Array }[], date = new Date()): Uint8Array<ArrayBuffer> {
  // MS-DOS local time, 2-second precision; the format starts in 1980.
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)
  const day = (Math.max(0, date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()

  const entries = files.map((f) => ({ name: new TextEncoder().encode(f.name), data: f.data, crc: crc32(f.data), offset: 0 }))
  const directorySize = entries.reduce((n, e) => n + 46 + e.name.length, 0)
  const out = new Uint8Array(entries.reduce((n, e) => n + 30 + e.name.length + e.data.length, 0) + directorySize + 22)
  const view = new DataView(out.buffer)
  let at = 0
  const u16 = (v: number) => {
    view.setUint16(at, v, true)
    at += 2
  }
  const u32 = (v: number) => {
    view.setUint32(at, v, true)
    at += 4
  }
  const raw = (b: Uint8Array) => {
    out.set(b, at)
    at += b.length
  }
  /** Fields shared by the local header and the central directory. */
  const common = (e: (typeof entries)[number]) => {
    u16(VERSION)
    u16(UTF8_NAMES)
    u16(0) // stored
    u16(time)
    u16(day)
    u32(e.crc)
    u32(e.data.length)
    u32(e.data.length)
    u16(e.name.length)
    u16(0) // no extra field
  }

  for (const e of entries) {
    e.offset = at
    u32(0x04034b50)
    common(e)
    raw(e.name)
    raw(e.data)
  }
  const directory = at
  for (const e of entries) {
    u32(0x02014b50)
    u16(MADE_BY)
    common(e)
    u16(0) // no comment
    u16(0) // disk
    u16(0) // internal attributes
    u32(FILE_MODE * 0x10000) // external attributes
    u32(e.offset)
    raw(e.name)
  }
  u32(0x06054b50)
  u16(0)
  u16(0)
  u16(entries.length)
  u16(entries.length)
  u32(directorySize)
  u32(directory)
  u16(0)
  return out
}
