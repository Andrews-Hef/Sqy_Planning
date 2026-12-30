/**
 * Days and times are those of the church, whatever the time zone of the device: 10:00 is 10:00 at the church.
 * A day is a YYYY-MM-DD text, never a Date: it has no time zone.
 */

const DAY_MS = 24 * 3_600_000
const DAY = /^\d{4}-\d{2}-\d{2}$/

const clocks = new Map<string, Intl.DateTimeFormat>()

function clockOf(timeZone: string) {
  // Formats are kept: creating one is slow, and some lists need one per person.
  const clock =
    clocks.get(timeZone) ??
    new Intl.DateTimeFormat('en-CA', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
  clocks.set(timeZone, clock)
  return clock
}

/** Day (YYYY-MM-DD) and time (HH:mm) shown by a clock at the church, as date and time inputs expect them. */
export function wallClock(instant: string | number, timeZone: string): { date: string; time: string } {
  const parts = Object.fromEntries(clockOf(timeZone).formatToParts(new Date(instant)).map((p) => [p.type, p.value]))
  return { date: `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` }
}

const dayFormats = new Map<string, Intl.DateTimeFormat>()

/** Day (YYYY-MM-DD) of an instant at the church; faster than `wallClock`, for long lists. */
export function dayFormatter(timeZone: string) {
  const day = dayFormats.get(timeZone) ?? new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  dayFormats.set(timeZone, day)
  return (iso: string) => day.format(new Date(iso))
}

/** Today (YYYY-MM-DD) at the church. */
export const todayIn = (timeZone: string, now = new Date()) => dayFormatter(timeZone)(now.toISOString())

/**
 * Instant when the church's clock shows this day and time; undefined while the day is empty or half typed.
 * Same rule as `zonedInstant` in the API (no code is shared between the two). On clock changes: a time
 * that happens twice is the first one; a time that is skipped moves one hour later.
 */
export function zonedInstant(date: string, time: string, timeZone: string): string | undefined {
  const wall = DAY.test(date) ? Date.parse(`${date}T${time}:00Z`) : NaN
  if (Number.isNaN(wall)) return undefined
  /** The clock's reading at `instant`, as if it were UTC. */
  const reading = (instant: number) => {
    const clock = wallClock(instant, timeZone)
    return Date.parse(`${clock.date}T${clock.time}:00Z`)
  }
  // The offset in force is the one of the day before or of the day after.
  const candidates = [wall - DAY_MS, wall + DAY_MS].map((t) => wall - (reading(t) - t))
  const exact = candidates.filter((t) => reading(t) === wall)
  return new Date(exact.length ? Math.min(...exact) : Math.max(...candidates)).toISOString()
}

/** Same, for a form that edits `previous`: left untouched, it keeps its instant, even in the hour that happens twice. */
export function editedInstant(date: string, time: string, timeZone: string, previous?: string): string | undefined {
  const before = previous && wallClock(previous, timeZone)
  return before && before.date === date && before.time === time ? previous : zonedInstant(date, time, timeZone)
}

export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10)

/** Monday of the week containing `day`. */
export const mondayOf = (day: string) => addDays(day, -((new Date(day).getUTCDay() + 6) % 7))

/** The next `weekday` (0 = Sunday … 6 = Saturday) after `day`, never `day` itself. */
export const nextWeekday = (day: string, weekday: number) => addDays(day, ((weekday - new Date(day).getUTCDay() + 6) % 7) + 1)

/** First day of the month `n` months after the one of `day`. */
export const addMonths = (day: string, n: number) =>
  new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 10)
