import { APP_TIME_ZONE } from '../calendar/rules'

const DAY_MS = 24 * 3_600_000

const wallFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

/** Date (YYYY-MM-DD) and time (HH:mm) shown by a clock at the church. */
export function wallClock(instant: Date): { date: string; time: string } {
  const parts = Object.fromEntries(wallFormat.formatToParts(instant).map((p) => [p.type, p.value]))
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` }
}

/** The clock's reading at `instant`, as if it were UTC (ms). */
const wallMs = (instant: number) => {
  const { date, time } = wallClock(new Date(instant))
  return Date.parse(`${date}T${time}:00Z`)
}

/**
 * Instant when the church's clock shows this date and time. On clock changes: a time
 * that happens twice is the first one; a time that is skipped moves one hour later.
 */
export function zonedInstant(date: string, time: string): Date {
  const wall = Date.parse(`${date}T${time}:00Z`)
  // The offset in force is the one of the day before or of the day after.
  const candidates = [wall - DAY_MS, wall + DAY_MS].map((t) => wall - (wallMs(t) - t))
  const exact = candidates.filter((t) => wallMs(t) === wall)
  return new Date(exact.length ? Math.min(...exact) : Math.max(...candidates))
}

/** False for dates such as 2027-02-30. */
export const isRealDay = (d: string) => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d

/** Calendar dates of a series: the first one, then every `everyWeeks` weeks. */
export function seriesDates(first: string, everyWeeks: number, occurrences: number): string[] {
  return Array.from({ length: occurrences }, (_, i) => new Date(Date.parse(first) + i * everyWeeks * 7 * DAY_MS).toISOString().slice(0, 10))
}
