import { twMerge } from 'tailwind-merge'

const longDate = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
const longDateYear = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
const shortDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' })
const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** "Dimanche 21 décembre" */
export const formatLongDate = (iso: string) => capitalize(longDate.format(new Date(iso)))
/** "21 décembre 2026" */
export const formatDateYear = (iso: string) => longDateYear.format(new Date(iso))
/** "21 déc." */
export const formatShortDate = (iso: string) => shortDate.format(new Date(iso))
/** "10:00" */
export const formatTime = (iso: string) => time.format(new Date(iso))

export const addMinutes = (iso: string, minutes: number) =>
  new Date(new Date(iso).getTime() + minutes * 60_000).toISOString()

export const formatDuration = (minutes: number) => {
  if (minutes < 60) return `${minutes} min`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`
}

export const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`

export const initials = (p: { firstName: string; lastName: string }) =>
  `${p.firstName.charAt(0)}${p.lastName.charAt(0)}`.toUpperCase()

/** Accent-insensitive, case-insensitive text normalisation for search. */
export const normalize = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export const isUpcoming = (iso: string) => new Date(iso).getTime() >= Date.now() - 3 * 3_600_000

/** Join class names, letting later Tailwind classes override earlier conflicting ones. */
export const cn = (...classes: (string | false | null | undefined)[]) => twMerge(classes.filter(Boolean).join(' '))
