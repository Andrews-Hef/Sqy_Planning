import { twMerge } from 'tailwind-merge'

const STYLES = {
  longDate: { weekday: 'long', day: 'numeric', month: 'long' },
  longDateFar: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
  longDateYear: { day: 'numeric', month: 'long', year: 'numeric' },
  dayMonth: { day: 'numeric', month: 'long' },
  shortDate: { day: 'numeric', month: 'short' },
  shortDateFar: { day: 'numeric', month: 'short', year: 'numeric' },
  weekday: { weekday: 'short', day: 'numeric' },
  month: { month: 'long', year: 'numeric' },
  shortMonth: { month: 'short' },
  shortWeekday: { weekday: 'short' },
  day: { day: 'numeric' },
  time: { hour: '2-digit', minute: '2-digit' },
  dateTime: { dateStyle: 'short', timeStyle: 'medium' },
} satisfies Record<string, Intl.DateTimeFormatOptions>

let displayZone = 'Europe/Paris'
/** Every date and time below is written on the church's clock. Called by the store when the data arrives. */
export const setDisplayZone = (timeZone: string) => {
  displayZone = timeZone
}

const formats = new Map<string, Intl.DateTimeFormat>()
function formatFor(style: keyof typeof STYLES, timeZone: string) {
  const key = `${style} ${timeZone}`
  const format = formats.get(key) ?? new Intl.DateTimeFormat('fr-FR', { ...STYLES[style], timeZone })
  formats.set(key, format)
  return format
}

const pad = (n: number) => String(n).padStart(2, '0')

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** An instant, on the church's clock, or a day without a time, the same everywhere. French writes the first of the month "1er", which Intl does not do. */
const inWords = (style: keyof typeof STYLES, iso: string) =>
  formatFor(style, iso.length === 10 ? 'UTC' : displayZone)
    .formatToParts(new Date(iso))
    .map(({ type, value }) => (type === 'day' && value === '1' ? '1er' : value))
    .join('')

const HALF_YEAR = 183 * 86_400_000
/** Past six months, a day and a month could be read as the ones of another year. */
const isFar = (iso: string) => Math.abs(new Date(iso).getTime() - Date.now()) > HALF_YEAR

/** "Dimanche 21 décembre", with the year when it is more than six months away. */
export const formatLongDate = (iso: string) => capitalize(inWords(isFar(iso) ? 'longDateFar' : 'longDate', iso))
/** "21 décembre 2026" */
export const formatDateYear = (iso: string) => inWords('longDateYear', iso)
/** "21 décembre" */
export const formatDayMonth = (iso: string) => inWords('dayMonth', iso)
/** "du 5 au 14 janvier", "du 28 janvier au 3 février" */
export const formatPeriod = (from: string, to: string) => {
  const [day, month] = formatDayMonth(from).split(' ')
  return `du ${formatDayMonth(to).endsWith(` ${month}`) ? day : `${day} ${month}`} au ${formatDayMonth(to)}`
}
/** "21 déc.", with the year when it is more than six months away. */
export const formatShortDate = (iso: string) => inWords(isFar(iso) ? 'shortDateFar' : 'shortDate', iso)
/** "lun. 21" */
export const formatWeekday = (day: string) => formatFor('weekday', 'UTC').format(new Date(day))
/** Pieces of a date shown on a DateTile: "dim.", "3", "janv." */
export const dateParts = (iso: string) => {
  const zone = iso.length === 10 ? 'UTC' : displayZone
  const part = (style: 'shortWeekday' | 'day' | 'shortMonth') => formatFor(style, zone).format(new Date(iso))
  return { weekday: part('shortWeekday'), day: part('day'), month: part('shortMonth') }
}
/** "10:00" */
export const formatTime = (iso: string) => formatFor('time', displayZone).format(new Date(iso))

/** "21/12/2026 10:00:00", for a spreadsheet. */
export const formatDateTime = (iso: string) => formatFor('dateTime', displayZone).format(new Date(iso))

const relative = new Intl.RelativeTimeFormat('fr-FR', { numeric: 'auto' })

/** "il y a 5 minutes", "hier", "il y a 3 jours"… then a short date past one week. */
export function formatRelative(iso: string) {
  const diffMin = Math.round((new Date(iso).getTime() - Date.now()) / 60_000)
  const abs = Math.abs(diffMin)
  if (abs < 1) return 'à l’instant'
  if (abs < 60) return relative.format(diffMin, 'minute')
  if (abs < 24 * 60) return relative.format(Math.round(diffMin / 60), 'hour')
  if (abs < 7 * 24 * 60) return relative.format(Math.round(diffMin / (24 * 60)), 'day')
  return formatShortDate(iso)
}

const euro = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
const euroCents = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' })
/** "1 250 €" */
export const formatEuro = (n: number) => euro.format(n)
/** "12,50 €" — keeps cents when there are some. */
export const formatEuroExact = (n: number) => (Number.isInteger(n) ? euro.format(n) : euroCents.format(n))

const percent = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 0 })
/** 0.256 → "26 %" */
export const formatPercent = (share: number) => percent.format(share)

/** "2026-01" → "janvier 2026" */
export const formatMonth = (month: string) => formatFor('month', 'UTC').format(new Date(`${month}-01`))
/** "2026-01" → "janv" */
export const formatShortMonth = (month: string) => formatFor('shortMonth', 'UTC').format(new Date(`${month}-01`)).replace('.', '')

export const addMinutes = (iso: string, minutes: number) =>
  new Date(new Date(iso).getTime() + minutes * 60_000).toISOString()

/** "19:00 – 21:00", and the day after is said: "22:00 – 01:00 (le lendemain)". At most a day long. */
export const formatTimes = (start: string, minutes: number, dash = ' – ') => {
  const end = addMinutes(start, minutes)
  const nextDay = minutes > 0 && dateParts(start).day !== dateParts(end).day
  return `${formatTime(start)}${dash}${formatTime(end)}${nextDay ? ' (le lendemain)' : ''}`
}

export const formatDuration = (minutes: number) => {
  if (minutes < 60) return `${minutes} min`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? `${h} h ${pad(m)}` : `${h} h`
}

/** "1 chant", "3 chants" */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`

export const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`

/** Order of a list of people: last name, then first name. */
export const byLastName = (a: { firstName: string; lastName: string }, b: { firstName: string; lastName: string }) =>
  a.lastName.localeCompare(b.lastName, 'fr') || a.firstName.localeCompare(b.firstName, 'fr')

export const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'fr')

export const initials = (p: { firstName: string; lastName: string }) =>
  `${p.firstName.charAt(0)}${p.lastName.charAt(0)}`.toUpperCase()

/** Accent-insensitive, case-insensitive text normalisation for search. */
export const normalize = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export const isUpcoming = (iso: string) => new Date(iso).getTime() >= Date.now() - 3 * 3_600_000

/** Join class names, letting later Tailwind classes override earlier conflicting ones. */
export const cn = (...classes: (string | false | null | undefined)[]) => twMerge(classes.filter(Boolean).join(' '))

/** "Église Saint-Jean · Lyon": the church's name and city, as set in Settings. */
export const churchLabel = (o: { name: string; city: string }) => [o.name, o.city].filter(Boolean).join(' · ')
