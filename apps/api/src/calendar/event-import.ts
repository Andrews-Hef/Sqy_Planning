/**
 * Règles de l'import d'événements depuis un tableau (CSV). Fonctions pures : l'aperçu et
 * l'écriture passent par le même `analyzeEvents`, donc l'API revalide tout.
 */
import type { EventCategory, EventImportRow } from '@rassemble/shared'
import { zonedInstant } from '../groups/rules'
import { CsvError, toCsv, unneutralize } from '../people/csv'
import { columnCount, fold, parseDate, type ReadFile } from '../people/import'
import { isRealDay } from '../common/days'
import { MAX_DURATION_MIN } from './rules'

type Column = 'title' | 'date' | 'start' | 'end' | 'duration' | 'location' | 'category' | 'description'

/** Titles of the columns: the one of the template, then the others recognised (already folded). */
const COLUMNS: Record<Column, { label: string; others: string[] }> = {
  title: { label: 'Titre', others: ['nom', 'evenement', 'titre de l evenement', 'nom de l evenement', 'intitule', 'title', 'subject', 'objet'] },
  date: { label: 'Date', others: ['jour', 'date de debut', 'start date'] },
  start: { label: 'Heure de début', others: ['heure', 'debut', 'heure debut', 'horaire', 'start time'] },
  end: { label: 'Heure de fin', others: ['fin', 'heure fin', 'end time'] },
  duration: { label: 'Durée', others: ['duree min', 'duree minutes', 'duree en minutes'] },
  location: { label: 'Lieu', others: ['salle', 'endroit', 'adresse', 'location'] },
  category: { label: 'Catégorie', others: ['type', 'categorie d evenement'] },
  description: { label: 'Description', others: ['details', 'remarques', 'commentaire', 'commentaires', 'notes'] },
}
const FIELDS = Object.keys(COLUMNS) as Column[]
const REQUIRED: Column[] = ['title', 'date', 'start']

/** As the event form. */
const DEFAULT_DURATION_MIN = 90
const DEFAULT_CATEGORY: EventCategory = 'communaute'
const MAX_LENGTH = { title: 120, location: 200, description: 1000 }

/** What the calendar calls each category, then other words for it (folded). */
const CATEGORIES: Record<EventCategory, { label: string; others: string[] }> = {
  culte: { label: 'Célébration', others: ['culte', 'celebrations', 'cultes'] },
  jeunes: { label: 'Jeunes', others: ['jeunesse', 'jeune'] },
  priere: { label: 'Prière', others: ['prieres', 'reunion de priere'] },
  formation: { label: 'Formation', others: ['formations'] },
  communaute: { label: 'Vie communautaire', others: ['communaute'] },
}

const quoteAll = (names: string[]) => names.map((n) => `« ${n} »`).join(', ')

/** The template: an import recognises every title. The duration is left out, the end time says the same. */
export const eventTemplate = () => toCsv([FIELDS.filter((f) => f !== 'duration').map((f) => COLUMNS[f].label)])

/** The column of each field, from its title. Refused when a required one is missing, or when two could be the same field: never chosen for the admin. */
export function eventColumns({ headers }: Pick<ReadFile, 'headers'>): Partial<Record<Column, number>> {
  const folded = headers.map(fold)
  const columns: Partial<Record<Column, number>> = {}
  for (const field of FIELDS) {
    const { label, others } = COLUMNS[field]
    const named = folded.flatMap((h, i) => (h === fold(label) ? [i] : []))
    const possible = named.length ? named : folded.flatMap((h, i) => (others.includes(h) ? [i] : []))
    if (possible.length > 1) throw new CsvError(`Plusieurs colonnes possibles pour « ${label} » : ${quoteAll(possible.map((i) => headers[i]))}. Gardez-en une seule.`)
    if (possible.length) columns[field] = possible[0]
  }
  const missing = REQUIRED.filter((f) => columns[f] === undefined)
  if (missing.length) {
    throw new CsvError(`${missing.length > 1 ? 'Colonnes introuvables' : 'Colonne introuvable'} : ${quoteAll(missing.map((f) => COLUMNS[f].label))}. Les titres des colonnes doivent être sur la première ligne, comme dans le modèle.`)
  }
  return columns
}

/** The columns left out although they hold something. */
export function eventNotices(file: Pick<ReadFile, 'headers' | 'rows'>): string[] {
  const used = new Set(Object.values(eventColumns(file)))
  const lost = Array.from({ length: columnCount(file) }, (_, i) => i).filter((i) => !used.has(i) && file.rows.some((r) => r[i]?.trim()))
  return lost.length ? [`Non importé : ${quoteAll(lost.map((i) => file.headers[i] || `Colonne ${i + 1}`))}.`] : []
}

/** "19:30", "19:30:00" (spreadsheets), "19h30" or "19h" → "19:30". */
export function parseTime(value: string): string | null {
  const match = /^(\d{1,2})(?::(\d{2})(?::\d{2})?|\s?h\s?(\d{2})?)$/i.exec(value)
  if (!match) return null
  const [hour, minute] = [Number(match[1]), Number(match[2] ?? match[3] ?? 0)]
  return hour < 24 && minute < 60 ? `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}` : null
}

/** "90", "90 min", "1h30", "1:30" → minutes. A small number alone is refused: 2 may be hours. */
export function parseDuration(value: string): number | null {
  const minutes = /^(\d{1,4})\s?(min|mn|minutes?)?$/i.exec(value)
  if (minutes) return minutes[2] || Number(minutes[1]) >= 10 ? Number(minutes[1]) : null
  if (/^24\s?h(\s?00)?$/i.test(value)) return MAX_DURATION_MIN
  const time = parseTime(value)
  return time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) : null
}

export function parseCategory(value: string): EventCategory | null {
  const v = fold(value)
  const found = Object.entries(CATEGORIES).find(([, { label, others }]) => v === fold(label) || others.includes(v))
  return found ? (found[0] as EventCategory) : null
}

const nextDay = (day: string) => new Date(Date.parse(day) + 24 * 3_600_000).toISOString().slice(0, 10)
const minutesBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / 60_000)

/** Same title, whatever the case and accents, at the same instant. */
const eventKey = (title: string, start: Date) => `${fold(title) || title}|${start.getTime()}`

export interface EventData {
  title: string
  category: EventCategory
  start: Date
  durationMin: number
  location: string
  description: string | null
}

export type AnalyzedEvent = EventImportRow & { data?: EventData }

/**
 * Validates every row and flags probable duplicates, against `existing` and the earlier rows of the file.
 * Times are read on the church's clock. An uncertain value is pointed out, never corrected silently.
 */
export function analyzeEvents(file: Pick<ReadFile, 'headers' | 'rows' | 'lines'>, existing: { title: string; start: Date }[], now: Date): AnalyzedEvent[] {
  const columns = eventColumns(file)
  const seen = new Map<string, number | undefined>(existing.map((e) => [eventKey(e.title, e.start), undefined]))

  return file.rows.map((cells, index) => {
    const line = file.lines[index]
    const cell = (field: Column) => {
      const i = columns[field]
      return i === undefined ? '' : unneutralize(cells[i] ?? '').trim()
    }
    const errors: string[] = []
    const warnings: string[] = []

    const title = cell('title').replace(/\s+/g, ' ')
    const location = cell('location').replace(/\s+/g, ' ')
    const description = cell('description')
    if (!title) errors.push('Titre manquant.')
    for (const [field, value] of Object.entries({ title, location, description }) as [keyof typeof MAX_LENGTH, string][]) {
      if (value.length > MAX_LENGTH[field]) errors.push(`${COLUMNS[field].label} : ${MAX_LENGTH[field]} caractères au maximum.`)
    }

    const rawCategory = cell('category')
    const category = rawCategory ? parseCategory(rawCategory) : DEFAULT_CATEGORY
    if (!category) errors.push(`Catégorie non reconnue (${Object.values(CATEGORIES).map((c) => c.label).join(', ')}).`)

    const rawDate = cell('date')
    const parsed = rawDate ? parseDate(rawDate) : { error: 'à remplir' }
    const day = typeof parsed === 'string' && isRealDay(parsed) ? parsed : null
    if (!day) errors.push(`Date : ${typeof parsed === 'string' ? 'année impossible' : parsed.error}.`)

    const time = (field: 'start' | 'end') => {
      const raw = cell(field)
      const value = parseTime(raw)
      if (raw && !value) errors.push(`${COLUMNS[field].label} : « ${raw.slice(0, 40)} » non reconnu (19:30 ou 19h30 attendu).`)
      return value
    }
    const startTime = time('start')
    if (!cell('start')) errors.push('Heure de début manquante.')
    const endTime = time('end')
    const rawDuration = cell('duration')
    const duration = rawDuration ? parseDuration(rawDuration) : null
    if (rawDuration && !duration) errors.push(`Durée : « ${rawDuration.slice(0, 40)} » non reconnue (90 min ou 1h30 attendu).`)

    const start = day && startTime ? zonedInstant(day, startTime) : null
    let durationMin = duration ?? DEFAULT_DURATION_MIN
    if (start && day && startTime && endTime) {
      if (endTime === startTime) errors.push('L’heure de fin est la même que l’heure de début.')
      const later = endTime < startTime
      durationMin = minutesBetween(start, zonedInstant(later ? nextDay(day) : day, endTime))
      if (duration && duration !== durationMin) errors.push('La durée et l’heure de fin ne disent pas la même chose. Gardez une seule des deux.')
      if (later) warnings.push(`Finit le lendemain à ${endTime}.`)
    } else if (!cell('end') && !rawDuration) warnings.push('Ni heure de fin ni durée : 1 h 30 par défaut.')
    if (durationMin > MAX_DURATION_MIN) errors.push('Un événement dure 24 heures au plus. Pour plusieurs jours, mettez une ligne par jour.')

    if (start && start < now) warnings.push('Cette date est déjà passée.')
    else if (start && start.getTime() > now.getTime() + 2 * 366 * 24 * 3_600_000) warnings.push('Dans plus de deux ans : vérifiez l’année.')

    const common = { line, errors, warnings, event: { title, location, ...(category && { category }), ...(start && { start: start.toISOString(), durationMin }) } }
    if (errors.length || !start || !category) return { ...common, status: 'error' as const }

    const data: EventData = { title, category, start, durationMin, location, description: description || null }
    const key = eventKey(title, start)
    if (seen.has(key)) return { ...common, status: 'duplicate' as const, data, duplicateOf: { line: seen.get(key) } }
    // Later rows are compared with this one too.
    seen.set(key, line)
    return { ...common, status: 'ready' as const, data }
  })
}
