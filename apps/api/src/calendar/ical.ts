/**
 * Minimal iCalendar writer (RFC 5545), pure functions only.
 * Times are written in UTC: the database stores instants, so each calendar app
 * shows the right local time on both sides of a clock change, without a VTIMEZONE.
 */

export interface IcalEvent {
  /** Stable from one download to the next, so apps update the entry instead of duplicating it. */
  uid: string
  start: Date
  /** 0: the event is written without an end (an instant, as RFC 5545 allows). */
  durationMin: number
  summary: string
  location?: string
  description?: string
  status: 'CONFIRMED' | 'TENTATIVE'
}

/** Longest content line, in bytes, without its CRLF. */
const MAX_LINE_BYTES = 75

/** 2026-06-21T08:00:00.000Z → 20260621T080000Z */
export const icalDate = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/[-:]/g, '')

/** TEXT value: escapes \ ; , and line breaks, drops the other control characters. */
export const escapeText = (s: string) =>
  s
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
    .replace(/[\\;,]/g, (c) => `\\${c}`)
    .replace(/\n/g, '\\n')

/** Folds a content line at 75 bytes, never in the middle of a character. */
export function foldLine(line: string): string {
  const lines: string[] = []
  let current = ''
  let bytes = 0
  for (const char of line) {
    const size = Buffer.byteLength(char)
    if (bytes + size > MAX_LINE_BYTES) {
      lines.push(current)
      // The leading space marks a continuation and counts in its 75 bytes.
      current = ' '
      bytes = 1
    }
    current += char
    bytes += size
  }
  return [...lines, current].join('\r\n')
}

function eventLines(e: IcalEvent, now: Date): string[] {
  return [
    'BEGIN:VEVENT',
    `UID:${escapeText(e.uid)}`,
    `DTSTAMP:${icalDate(now)}`,
    `DTSTART:${icalDate(e.start)}`,
    ...(e.durationMin > 0 ? [`DTEND:${icalDate(new Date(e.start.getTime() + e.durationMin * 60_000))}`] : []),
    `SUMMARY:${escapeText(e.summary)}`,
    ...(e.location ? [`LOCATION:${escapeText(e.location)}`] : []),
    ...(e.description ? [`DESCRIPTION:${escapeText(e.description)}`] : []),
    `STATUS:${e.status}`,
    'END:VEVENT',
  ]
}

/** A whole calendar, ready to serve as text/calendar. */
export function toIcal(name: string, events: IcalEvent[], now = new Date()): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Rassemble//Agenda//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(name)}`,
    // How often apps should come back (Google decides by itself).
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
    'X-PUBLISHED-TTL:PT6H',
    ...events.flatMap((e) => eventLines(e, now)),
    'END:VCALENDAR',
  ]
  return lines.map((l) => `${foldLine(l)}\r\n`).join('')
}
