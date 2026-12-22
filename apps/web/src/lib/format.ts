import { twMerge } from 'tailwind-merge'

const longDate = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
const longDateYear = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
const dayMonth = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' })
const shortDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' })
const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })

const pad = (n: number) => String(n).padStart(2, '0')

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The instant to show. A day without a time is read at noon: at midnight UTC, it would be the day before west of Greenwich. */
const toDate = (iso: string) => new Date(iso.length === 10 ? dayIso(iso) : iso)

/** French writes the first of the month "1er", which Intl does not do. */
const inWords = (format: Intl.DateTimeFormat, iso: string) =>
  format
    .formatToParts(toDate(iso))
    .map(({ type, value }) => (type === 'day' && value === '1' ? '1er' : value))
    .join('')

/** "Dimanche 21 décembre" */
export const formatLongDate = (iso: string) => capitalize(inWords(longDate, iso))
/** "21 décembre 2026" */
export const formatDateYear = (iso: string) => inWords(longDateYear, iso)
/** "21 décembre" */
export const formatDayMonth = (iso: string) => inWords(dayMonth, iso)
/** "21 déc." */
export const formatShortDate = (iso: string) => inWords(shortDate, iso)
/** "10:00" */
export const formatTime = (iso: string) => time.format(new Date(iso))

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

const monthYear = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
/** "2026-01" → "janvier 2026" */
export const formatMonth = (month: string) => monthYear.format(new Date(`${month}-01T00:00:00Z`))

export const addMinutes = (iso: string, minutes: number) =>
  new Date(new Date(iso).getTime() + minutes * 60_000).toISOString()

export const formatDuration = (minutes: number) => {
  if (minutes < 60) return `${minutes} min`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? `${h} h ${pad(m)}` : `${h} h`
}

/** "1 chant", "3 chants" */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`

export const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`

export const initials = (p: { firstName: string; lastName: string }) =>
  `${p.firstName.charAt(0)}${p.lastName.charAt(0)}`.toUpperCase()

/** Accent-insensitive, case-insensitive text normalisation for search. */
export const normalize = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export const isUpcoming = (iso: string) => new Date(iso).getTime() >= Date.now() - 3 * 3_600_000

const dayFormats = new Map<string, Intl.DateTimeFormat>()

/** Day (YYYY-MM-DD) of an ISO datetime in a given time zone, whatever the zone of this device. */
export function dayFormatter(timeZone: string) {
  // Kept: creating a format is slow, and some lists need one per person.
  const day = dayFormats.get(timeZone) ?? new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  dayFormats.set(timeZone, day)
  return (iso: string) => day.format(new Date(iso))
}

/** Today (YYYY-MM-DD) on the church's clock, whatever the zone of this device. */
export const todayIn = (timeZone: string, now = new Date()) => dayFormatter(timeZone)(now.toISOString())

/** Day (YYYY-MM-DD) and time (HH:mm) on this device, as date and time inputs expect them. */
export function localDay(date: Date | string) {
  const d = new Date(date)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
export function localTime(date: Date | string) {
  const d = new Date(date)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}
/** Today as YYYY-MM-DD on this device. */
export const localToday = () => localDay(new Date())

/** A YYYY-MM-DD day read at noon, so the time zone never shifts it. */
export const dayIso = (d: string) => `${d}T12:00:00`

/** Join class names, letting later Tailwind classes override earlier conflicting ones. */
export const cn = (...classes: (string | false | null | undefined)[]) => twMerge(classes.filter(Boolean).join(' '))

/** "Église Saint-Jean · Lyon": the church's name and city, as set in Settings. */
export const churchLabel = (o: { name: string; city: string }) => [o.name, o.city].filter(Boolean).join(' · ')
