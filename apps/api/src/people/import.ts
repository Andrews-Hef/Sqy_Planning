/**
 * Règles de l'import et de l'export des fiches. Fonctions pures : l'aperçu et
 * l'écriture passent par le même `analyzeImport`, donc l'API revalide tout.
 */
import type { HouseholdRole, ImportField, ImportMapping, ImportRow, ImportTarget, ListChoice, MembershipStatus, Person } from '@rassemble/shared'
import { ageOn } from '../common/days'
import { EMAIL_REFUSED, isFicheEmail } from '../common/email'
import { CsvError, decodeCsv, parseCsv, toCsv, unneutralize, type CsvDelimiter, type CsvEncoding } from './csv'
import { isWorkbook, readXlsx } from './xlsx'
import type { StoredValue } from './custom-fields'

export const MAX_ROWS = 1000
export const MAX_BYTES = 1024 * 1024
export const TOO_BIG = 'Le fichier dépasse 1 Mo. Découpez-le en plusieurs fichiers, en recopiant la ligne de titres en haut de chacun.'

/** "1 000", without breaking the line. */
const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0')

export const FIELDS: ImportField[] = ['firstName', 'lastName', 'gender', 'email', 'phone', 'address', 'city', 'birthdate', 'status', 'tags', 'joinedAt', 'notes', 'household', 'householdRole']

/** Column titles of the template and of the export. */
export const FIELD_LABEL: Record<ImportField, string> = {
  firstName: 'Prénom',
  lastName: 'Nom',
  gender: 'Genre',
  email: 'E-mail',
  phone: 'Téléphone',
  address: 'Adresse',
  city: 'Ville',
  birthdate: 'Date de naissance',
  status: 'Statut',
  tags: 'Tags',
  joinedAt: 'Arrivé(e) le',
  notes: 'Remarques',
  household: 'Nom du foyer',
  householdRole: 'Rôle dans le foyer',
}

/** Same limits as the person form (CreatePersonDto). */
const MAX_LENGTH: Partial<Record<ImportField, number>> = { firstName: 80, lastName: 80, email: 200, phone: 40, address: 200, city: 100, notes: 2000, household: 80 }

/** Other words for the first statuses, whatever they are called now (folded). */
const STATUS_WORDS: Record<MembershipStatus, string[]> = {
  participant: ['participante', 'participant e', 'participant regulier', 'participante reguliere'],
  sympathisant: ['sympathisante'],
  visiteur: ['visiteuse'],
  inactif: ['inactive'],
}

/**
 * Accent, case and punctuation-insensitive form, for headers and duplicate names.
 * Letters of every alphabet are kept: otherwise all Arabic or Chinese names would look the same.
 */
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** Header names recognised for each field (already folded). Only names with a single possible meaning. */
const SYNONYMS: Record<ImportField, string[]> = {
  firstName: ['prenom', 'prenoms', 'prenom s', 'first name', 'firstname', 'given name'],
  lastName: ['nom', 'nom de famille', 'nom d usage', 'last name', 'lastname', 'surname', 'family name'],
  gender: ['genre', 'sexe', 'gender', 'sex', 'civilite', 'h f', 'f h', 'm f', 'f m'],
  email: ['e mail', 'email', 'mail', 'courriel', 'adresse e mail', 'adresse mail', 'adresse email', 'adresse courriel', 'adresse electronique', 'courrier electronique', 'mel'],
  phone: [
    ...['telephone', 'tel'].flatMap((t) => [t, `${t} portable`, `${t} mobile`, `${t} fixe`, `${t} domicile`, `numero de ${t}`, `n de ${t}`]),
    ...['portable', 'mobile', 'fixe', 'gsm', 'phone', 'numero de portable'],
  ],
  address: ['adresse', 'adresse postale', 'adresse complete', 'adresse 1', 'address', 'rue'],
  city: ['ville', 'commune', 'city', 'localite'],
  birthdate: ['date de naissance', 'naissance', 'date naissance', 'date de naissance jj mm aaaa', 'ne le', 'ne e le', 'nee le', 'ne nee le', 'ne ou nee le', 'birthdate', 'birthday', 'date of birth', 'anniversaire'],
  status: ['statut', 'status'],
  tags: ['tags', 'tag', 'etiquettes', 'etiquette', 'roles', 'tags roles'],
  joinedAt: ['arrive e le', 'arrive le', 'arrivee le', 'date d arrivee', 'date arrivee', 'arrivee', 'membre depuis', 'joined', 'date d inscription'],
  notes: ['notes', 'note', 'remarques', 'remarque', 'commentaire', 'commentaires', 'observation', 'observations'],
  household: ['nom du foyer', 'foyer', 'household'],
  householdRole: ['role dans le foyer', 'role foyer', 'household role'],
}

/** A custom field a column can be mapped to. Built by importTargets() in custom-fields.ts, with the rules of the form. */
export interface CustomTarget {
  key: `custom:${string}`
  fieldId: string
  name: string
  isNamed: (header: string) => boolean
  /** What to store for a cell that is not empty, or why it is refused. */
  read: (cell: string) => { stored: StoredValue | null } | { error: string }
}

/** Columns whose title may mean this field. */
const candidates = (folded: string[], field: ImportField) => folded.flatMap((h, i) => (SYNONYMS[field].includes(h) ? [i] : []))

/**
 * Proposed column for each field, from the header names. Each column is used once.
 * The custom fields come first: their exact name says more than a synonym ("Commentaires" for the notes).
 * Of several possible columns ("Tél. fixe" and "Portable"), only one with the very name of the field is
 * proposed; otherwise none is, and columnNotices() says so.
 */
export function suggestMapping(headers: string[], custom: CustomTarget[] = []): ImportMapping {
  const mapping: ImportMapping = {}
  const used = new Set<number>()
  for (const { key, isNamed } of custom) {
    const index = headers.findIndex((h, i) => !used.has(i) && isNamed(h))
    if (index >= 0) {
      mapping[key] = index
      used.add(index)
    }
  }
  const folded = headers.map(fold)
  for (const field of FIELDS) {
    const possible = candidates(folded, field).filter((i) => !used.has(i))
    const named = possible.filter((i) => folded[i] === fold(FIELD_LABEL[field]))
    const [index, other] = named.length ? named : possible
    if (index !== undefined && other === undefined) {
      mapping[field] = index
      used.add(index)
    }
  }
  return mapping
}

export const quoteAll = (names: string[]) => names.map((n) => `« ${n} »`).join(', ')

/** What the admin should know about the columns: fields with several possible ones, and those left out although they hold something. */
export function columnNotices({ headers, rows }: Pick<ReadFile, 'headers' | 'rows'>, mapping: ImportMapping): string[] {
  const notices: string[] = []
  const folded = headers.map(fold)
  const title = (i: number) => headers[i] || `Colonne ${i + 1}`
  const left = new Set(Array.from({ length: columnCount({ headers, rows }) }, (_, i) => i))
  for (const index of Object.values(mapping)) if (index != null) left.delete(index)

  for (const field of FIELDS) {
    const others = candidates(folded, field).filter((i) => left.has(i))
    const chosen = mapping[field]
    if (!others.length || (chosen == null && others.length === 1)) continue
    const names = quoteAll(others.map(title))
    notices.push(
      chosen == null
        ? `${FIELD_LABEL[field]} : plusieurs colonnes possibles (${names}). Choisissez celle à importer.`
        : `${FIELD_LABEL[field]} : une seule colonne est importée, « ${title(chosen)} ». Autre possibilité : ${names}.`,
    )
    for (const i of others) left.delete(i)
  }

  const lost = [...left].filter((i) => rows.some((r) => r[i]?.trim()))
  if (lost.length) notices.push(`Non importé : ${quoteAll(lost.map(title))}. Pour garder une colonne, créez d’abord dans les Réglages un champ personnalisé du même nom.`)
  return notices
}

/** Some rows may be longer than the titles. */
export const columnCount = ({ headers, rows }: Pick<ReadFile, 'headers' | 'rows'>) => rows.reduce((max, r) => Math.max(max, r.length), headers.length)

/** Errors in the mapping itself (unknown field, column used twice, names missing). */
export function mappingErrors(mapping: ImportMapping, columns: number, custom: CustomTarget[] = []): string[] {
  const errors: string[] = []
  const labels = new Map<string, string>([...FIELDS.map((f) => [f, FIELD_LABEL[f]] as const), ...custom.map((c) => [c.key, c.name] as const)])
  const seen = new Map<number, string>()
  for (const [key, index] of Object.entries(mapping)) {
    if (index === null || index === undefined) continue
    const label = labels.get(key)
    if (label === undefined) {
      errors.push(`Champ inconnu : ${key}.`)
      continue
    }
    if (!Number.isInteger(index) || index < 0 || index >= columns) {
      errors.push(`Colonne invalide pour « ${label} ».`)
      continue
    }
    const other = seen.get(index)
    if (other) errors.push(`La même colonne est associée à « ${other} » et à « ${label} ».`)
    seen.set(index, label)
  }
  if (mapping.firstName == null) errors.push('Associez une colonne au prénom.')
  if (mapping.lastName == null) errors.push('Associez une colonne au nom.')
  return errors
}

const pad = (n: number, length = 2) => String(n).padStart(length, '0')

const isValidDay = (y: number, m: number, d: number) => {
  if (m < 1 || m > 12 || d < 1) return false
  const iso = `${pad(y, 4)}-${pad(m)}-${pad(d)}`
  return new Date(iso).toISOString().startsWith(iso)
}

/**
 * "JJ/MM/AAAA" (French order, always) or "AAAA-MM-JJ" → "AAAA-MM-JJ".
 * An impossible date is refused, never "fixed" by swapping day and month.
 */
export function parseDate(value: string): string | { error: string } {
  const v = value.trim()
  let y: number, m: number, d: number
  let match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v)
  if (match) {
    d = Number(match[1])
    m = Number(match[2])
    y = Number(match[3])
  } else if ((match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v))) {
    y = Number(match[1])
    m = Number(match[2])
    d = Number(match[3])
  } else if (/^\d{5}([.,]\d+)?$/.test(v)) {
    // Not converted: the same number is another day in a file made by an old Excel for Mac.
    return { error: `« ${v} » est le numéro d’une date dans le tableur. Mettez la colonne au format Date (JJ/MM/AAAA), puis enregistrez de nouveau le fichier` }
  } else if (/^(19|20)\d{2}$/.test(v)) {
    return { error: 'année seule, il manque le jour et le mois' }
  } else {
    return { error: `format non reconnu (JJ/MM/AAAA ou AAAA-MM-JJ attendu)` }
  }
  if (y < 1 || !isValidDay(y, m, d)) return { error: 'cette date n’existe pas' }
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`
}

export function parseGender(value: string): 'F' | 'M' | null {
  const v = fold(value)
  if (['f', 'femme', 'feminin', 'mme', 'madame', 'mlle', 'melle', 'w', 'woman', 'female'].includes(v)) return 'F'
  if (['m', 'h', 'homme', 'masculin', 'mr', 'monsieur', 'man', 'male'].includes(v)) return 'M'
  return null
}

/** The choice a cell names: by its name first, then by its id or one of `words`. Whatever the case, accents and punctuation. */
export function findChoice(value: string, choices: ListChoice[], words: Record<string, string[]>): string | null {
  const v = fold(value)
  const found = choices.find((c) => (fold(c.name) || c.name) === (v || value)) ?? choices.find((c) => fold(c.id) === v || words[c.id]?.includes(v))
  return found?.id ?? null
}

export function parseHouseholdRole(value: string): HouseholdRole | null {
  const v = fold(value)
  if (['adulte', 'adultes', 'parent', 'adult'].includes(v)) return 'adulte'
  if (['enfant', 'enfants', 'child'].includes(v)) return 'enfant'
  return null
}

/** Names that differ only by case, accents or punctuation are the same household. */
export const householdKey = (name: string) => fold(name) || name

/** A number shortened by a spreadsheet ("6,12E+08"): its digits are lost. */
const SCIENTIFIC = /^\d([.,]\d+)?E\+?\d+$/i

/**
 * A spreadsheet that takes a phone for a number drops its first zero, or its "+": "612345678", "33612345678".
 * Returns the whole number when `value` looks like that. Not certain (a foreign number may have 9 digits), so
 * it is only applied when the admin asks for it.
 */
export function completePhone(value: string): string | null {
  if (/^[1-9](?:[\s.-]?\d){8}$/.test(value)) return `0${value}`
  return /^33(?:[\s.-]?\d){9}$/.test(value) && !/^33[\s.-]?0/.test(value) ? `+${value}` : null
}

/** One tag of a list: between quotes (doubled inside, as in a CSV file), or up to the next separator. */
const TAG = /\s*"((?:[^"]|"")*)"\s*(?=[,;|]|$)|[^,;|]+/g

/** "Louange, Accueil" → ["Louange", "Accueil"] (also `;` or `|`), without repeats. A tag between quotes may hold a separator. */
export function parseTags(value: string): string[] {
  const tags = [...value.matchAll(TAG)].map(([raw, quoted]) => (quoted?.replaceAll('""', '"') ?? raw).trim()).filter(Boolean)
  return [...new Set(tags)]
}

/** Reverse of `parseTags`: only a tag that would be cut, or lose its quotes, is written between quotes. */
export const tagsText = (tags: string[]) => tags.map((t) => (/[,;|]|^\s*"/.test(t) ? `"${t.replaceAll('"', '""')}"` : t)).join(', ')

/** An imported fiche always has these fields (only the member view of others leaves them out). */
export type PersonData = Omit<Person, 'id' | 'notes'> & Required<Pick<Person, 'tags' | 'joinedAt'>> & { notes?: string }

export interface ExistingPerson {
  id: string
  firstName: string
  lastName: string
  email: string
}

export interface AnalyzedRow extends ImportRow {
  data?: PersonData
  /** Custom fields filled in on this row. */
  custom?: { fieldId: string; stored: StoredValue }[]
  household?: { name: string; role: HouseholdRole }
  /** Holds a value a file should not, but a fiche may: refused, unless `keepDoubtful`. */
  doubtful: boolean
  /** The phone looks cut by a spreadsheet, see completePhone(). */
  cutPhone: boolean
}

export interface ReadFile {
  /** Of a text file. An Excel file has a sheet instead. */
  encoding?: CsvEncoding
  delimiter?: CsvDelimiter
  sheet?: string
  /** What was left out of the file before reading its columns. */
  notices: string[]
  headers: string[]
  rows: string[][]
  lines: number[]
}

/** Not a text, or a damaged one. The database refuses this character. */
const unreadable = (format: string) => new CsvError(`Le fichier contient des caractères illisibles. Enregistrez-le de nouveau en ${format}.`)

function readText(bytes: Buffer) {
  const { text, encoding } = decodeCsv(bytes)
  if (text.includes('\0')) throw unreadable('CSV (UTF-8)')
  return { encoding, notices: [], ...parseCsv(text) }
}

/** Rows a title may take above the table. */
const MAX_TITLE_ROWS = 10

function readWorkbook(bytes: Buffer) {
  const { sheet, others, rows, lines } = readXlsx(bytes, MAX_ROWS + MAX_TITLE_ROWS)
  if (rows.some((r) => r.some((c) => c.includes('\0')))) throw unreadable('Excel (.xlsx)')
  const notices = others.length ? [`Seule la feuille « ${sheet} » est lue. Pour importer aussi ${quoteAll(others)}, mettez chaque feuille dans son propre fichier.`] : []
  // A name alone above the table (Numbers adds one): an import always needs several columns.
  const top = rows.slice(0, MAX_TITLE_ROWS + 1).findIndex((r) => r.filter((c) => c.trim()).length > 1)
  if (top > 0) {
    notices.push(`Les titres des colonnes sont lus sur la ligne ${lines[top]}. Ignoré au-dessus : ${quoteAll(rows.slice(0, top).map((r) => r.find((c) => c.trim())!.trim().slice(0, 80)))}.`)
    rows.splice(0, top)
    lines.splice(0, top)
  }
  return { sheet, notices, rows, lines }
}

/** base64 → headers and data rows. Throws CsvError with a French message. */
export function readFile(base64: string): ReadFile {
  const bytes = Buffer.from(base64, 'base64')
  if (bytes.length === 0) throw new CsvError('Le fichier est vide.')
  if (bytes.length > MAX_BYTES) throw new CsvError(TOO_BIG)
  const { rows, lines, ...source } = isWorkbook(bytes) ? readWorkbook(bytes) : readText(bytes)
  if (rows.length === 0) throw new CsvError('Le fichier est vide.')
  const [headers, ...data] = rows
  if (data.length === 0) throw new CsvError('Le fichier ne contient que la ligne de titres.')
  if (data.length > MAX_ROWS) {
    const files = Math.ceil(data.length / MAX_ROWS)
    throw new CsvError(
      `Le fichier contient ${thousands(data.length)} lignes : ${thousands(MAX_ROWS)} au maximum par import. Découpez-le en ${files} fichiers de ${thousands(MAX_ROWS)} lignes au plus, en recopiant la ligne de titres en haut de chacun, puis importez-les l’un après l’autre.`,
    )
  }
  return { ...source, headers: headers.map((h) => unneutralize(h.trim()).trim()), rows: data, lines: lines.slice(1) }
}

const nameKey = (p: { firstName: string; lastName: string }) => `${fold(p.firstName)}|${fold(p.lastName)}`

/**
 * Validates every row and flags probable duplicates: same e-mail, or same first
 * and last name ignoring accents and case, against existing fiches and earlier
 * rows of the file. `today` is YYYY-MM-DD (default arrival date, birthdate limit).
 * `keepDoubtful`: for an export of the app, whose fiches must all come back as they were.
 * `completePhones`: write the phones cut by a spreadsheet in full. Otherwise they are only pointed out.
 */
export function analyzeImport(
  file: Pick<ReadFile, 'rows' | 'lines'>,
  mapping: ImportMapping,
  existing: ExistingPerson[],
  options: { today: string; statuses: ListChoice[]; defaultGender?: 'F' | 'M'; custom?: CustomTarget[]; keepDoubtful?: boolean; completePhones?: boolean },
): AnalyzedRow[] {
  const byEmail = new Map<string, { name: string; line?: number }>()
  const byName = new Map<string, { name: string; line?: number }>()
  for (const p of existing) {
    const name = `${p.firstName} ${p.lastName}`
    if (p.email.trim()) byEmail.set(p.email.trim().toLowerCase(), { name })
    byName.set(nameKey(p), { name })
  }

  return file.rows.map((cells, index) => {
    const line = file.lines[index]
    const cell = (target: ImportTarget) => {
      const i = mapping[target]
      return i == null ? '' : unneutralize(cells[i] ?? '').trim()
    }
    const errors: string[] = []
    const warnings: string[] = []
    let doubtful = false
    const doubt = (reason: string) => {
      doubtful = true
      if (!options.keepDoubtful) errors.push(reason)
    }
    const label = (f: ImportField) => FIELD_LABEL[f]

    for (const [field, max] of Object.entries(MAX_LENGTH) as [ImportField, number][]) {
      if (cell(field).length > max) errors.push(`${label(field)} : ${max} caractères au maximum.`)
    }

    const firstName = cell('firstName')
    const lastName = cell('lastName')
    if (!firstName) errors.push('Prénom manquant.')
    if (!lastName) errors.push('Nom manquant.')

    const email = cell('email')
    if (email && !isFicheEmail(email)) doubt(EMAIL_REFUSED)

    const rawPhone = cell('phone')
    if (SCIENTIFIC.test(rawPhone)) doubt(`Téléphone : « ${rawPhone} » a été abrégé par le tableur. Mettez la colonne au format Texte et saisissez de nouveau le numéro.`)
    else if (rawPhone && (!/\d/.test(rawPhone) || rawPhone.includes('?'))) doubt(`Téléphone : « ${rawPhone} » n’est pas un numéro complet.`)
    const completed = completePhone(rawPhone)
    const phone = (options.completePhones && completed) || rawPhone
    if (completed) warnings.push(options.completePhones ? `Téléphone complété : ${rawPhone} devient ${completed}.` : `Téléphone : ${rawPhone} semble incomplet (${completed} ?).`)

    let gender: 'F' | 'M' | undefined = options.defaultGender
    const rawGender = cell('gender')
    if (rawGender) {
      const g = parseGender(rawGender)
      if (g) gender = g
      else errors.push('Genre non reconnu (F ou M).')
    }

    let status: MembershipStatus = 'visiteur'
    const rawStatus = cell('status')
    if (rawStatus) {
      const s = findChoice(rawStatus, options.statuses, STATUS_WORDS)
      if (s) status = s
      else errors.push(`Statut non reconnu. Choix possibles : ${quoteAll(options.statuses.map((c) => c.name))}.`)
    }

    const date = (field: 'birthdate' | 'joinedAt') => {
      const raw = cell(field)
      if (!raw) return undefined
      const parsed = parseDate(raw)
      if (typeof parsed !== 'string') {
        errors.push(`${label(field)} : ${parsed.error}.`)
        return undefined
      }
      if (parsed < '1900') doubt(`${label(field)} : année antérieure à 1900.`)
      if (parsed > options.today) doubt(`${label(field)} : date dans le futur.`)
      return parsed
    }
    const birthdate = date('birthdate')
    const joinedAt = date('joinedAt') ?? options.today

    const householdName = cell('household')
    const rawRole = cell('householdRole')
    const role = rawRole ? parseHouseholdRole(rawRole) : birthdate && ageOn(options.today, birthdate) < 18 ? 'enfant' : 'adulte'
    if (!role) errors.push('Rôle dans le foyer non reconnu (Adulte ou Enfant).')
    if (rawRole && !householdName) warnings.push('Rôle dans le foyer ignoré : le nom du foyer est vide.')
    const household = householdName && role ? { name: householdName, role } : undefined

    const tags = parseTags(cell('tags'))
    if (tags.length > 20) doubt('Tags : 20 au maximum.')
    if (tags.some((t) => t.length > 50)) doubt('Tags : 50 caractères au maximum chacun.')

    const custom = (options.custom ?? []).flatMap(({ key, fieldId, read }) => {
      const raw = cell(key)
      if (!raw) return []
      const value = read(raw)
      if ('error' in value) errors.push(value.error)
      return 'error' in value || !value.stored ? [] : [{ fieldId, stored: value.stored }]
    })

    const person = { firstName, lastName, email, phone, city: cell('city'), birthdate }
    const common = { line, errors, warnings, person, doubtful, cutPhone: completed !== null }
    if (errors.length) return { ...common, status: 'error' as const }

    const data: PersonData = {
      ...person,
      gender,
      address: cell('address'),
      status,
      tags,
      joinedAt,
      ...(cell('notes') && { notes: cell('notes') }),
    }

    const key = nameKey(person)
    const emailKey = email.toLowerCase()
    const sameEmail = email ? byEmail.get(emailKey) : undefined
    const sameName = byName.get(key)
    // Later rows are compared with this one too, whether or not it gets imported.
    if (email && !sameEmail) byEmail.set(emailKey, { name: `${firstName} ${lastName}`, line })
    if (!sameName) byName.set(key, { name: `${firstName} ${lastName}`, line })

    if (sameEmail) return { ...common, status: 'duplicate' as const, data, custom, household, duplicateOf: { ...sameEmail, reason: 'email' as const } }
    if (sameName) return { ...common, status: 'duplicate' as const, data, custom, household, duplicateOf: { ...sameName, reason: 'name' as const } }
    return { ...common, status: 'ready' as const, data, custom, household }
  })
}

const frDate = (iso?: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '')

/** Columns added after those of every fiche, in the export. */
export interface ExtraColumns {
  headers: string[]
  cellsOf: (personId: string) => string[]
}

/** The fiches as CSV: an import recognises every column. */
export function peopleCsv(people: Person[], statuses: ListChoice[], extra: ExtraColumns, householdOf: Map<string, { name: string; role: HouseholdRole }> = new Map()): string {
  const header = [...FIELDS.map((f) => FIELD_LABEL[f]), ...extra.headers]
  const statusName = new Map(statuses.map((c) => [c.id, c.name]))
  const rows = people.map((p) => [
    p.firstName,
    p.lastName,
    p.gender ?? '',
    p.email,
    p.phone,
    p.address,
    p.city,
    frDate(p.birthdate),
    statusName.get(p.status) ?? '',
    tagsText(p.tags ?? []),
    frDate(p.joinedAt),
    p.notes ?? '',
    householdOf.get(p.id)?.name ?? '',
    { adulte: 'Adulte', enfant: 'Enfant', '': '' }[householdOf.get(p.id)?.role ?? ''],
    ...extra.cellsOf(p.id),
  ])
  return toCsv([header, ...rows])
}
