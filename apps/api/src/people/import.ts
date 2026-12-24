/**
 * Règles de l'import et de l'export des fiches. Fonctions pures : l'aperçu et
 * l'écriture passent par le même `analyzeImport`, donc l'API revalide tout.
 */
import type { ImportField, ImportMapping, ImportRow, ImportTarget, MembershipStatus, Person } from '@rassemble/shared'
import { EMAIL_REFUSED, isFicheEmail } from '../common/email'
import { CsvError, decodeCsv, parseCsv, toCsv, unneutralize, type CsvDelimiter, type CsvEncoding } from './csv'
import type { ValueColumns } from './custom-fields'

export const MAX_ROWS = 1000
export const MAX_BYTES = 1024 * 1024

export const FIELDS: ImportField[] = ['firstName', 'lastName', 'gender', 'email', 'phone', 'address', 'city', 'birthdate', 'status', 'tags', 'joinedAt', 'notes']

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
  notes: 'Notes',
}

/** Same limits as the person form (CreatePersonDto). */
const MAX_LENGTH: Partial<Record<ImportField, number>> = { firstName: 80, lastName: 80, email: 200, phone: 40, address: 200, city: 100, notes: 2000 }

const STATUS_LABEL: Record<MembershipStatus, string> = { membre: 'Membre', participant: 'Participant régulier', visiteur: 'Visiteur', inactif: 'Inactif' }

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

/** Header names recognised for each field (already folded). */
const SYNONYMS: Record<ImportField, string[]> = {
  firstName: ['prenom', 'prenoms', 'first name', 'firstname', 'given name'],
  lastName: ['nom', 'nom de famille', 'last name', 'lastname', 'surname', 'family name'],
  gender: ['genre', 'sexe', 'gender', 'sex', 'civilite'],
  email: ['e mail', 'email', 'mail', 'courriel', 'adresse e mail', 'adresse mail', 'adresse email'],
  phone: ['telephone', 'tel', 'portable', 'mobile', 'phone', 'numero de telephone', 'telephone portable'],
  address: ['adresse', 'adresse postale', 'address', 'rue'],
  city: ['ville', 'commune', 'city', 'localite'],
  birthdate: ['date de naissance', 'naissance', 'ne le', 'ne e le', 'nee le', 'birthdate', 'birthday', 'date of birth', 'anniversaire'],
  status: ['statut', 'status'],
  tags: ['tags', 'tag', 'etiquettes', 'etiquette', 'roles', 'tags roles'],
  joinedAt: ['arrive e le', 'arrive le', 'arrivee le', 'date d arrivee', 'arrivee', 'membre depuis', 'joined', 'date d inscription'],
  notes: ['notes', 'note', 'remarques', 'remarque', 'commentaire', 'commentaires'],
}

/** A custom field a column can be mapped to. Built by importTargets() in custom-fields.ts, with the rules of the form. */
export interface CustomTarget {
  key: `custom:${string}`
  fieldId: string
  name: string
  isNamed: (header: string) => boolean
  /** What to store for a cell that is not empty, or why it is refused. */
  read: (cell: string) => { columns: ValueColumns | null } | { error: string }
}

/**
 * Proposed column for each field, from the header names. Each column is used once.
 * The custom fields come first: their exact name says more than a synonym ("Commentaires" for the notes).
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
    const index = folded.findIndex((h, i) => !used.has(i) && SYNONYMS[field].includes(h))
    if (index >= 0) {
      mapping[field] = index
      used.add(index)
    }
  }
  return mapping
}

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
  } else {
    return { error: `format non reconnu (JJ/MM/AAAA ou AAAA-MM-JJ attendu)` }
  }
  if (y < 1 || !isValidDay(y, m, d)) return { error: 'cette date n’existe pas' }
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`
}

export function parseGender(value: string): 'F' | 'M' | null {
  const v = fold(value)
  if (['f', 'femme', 'feminin', 'mme', 'madame', 'mlle', 'w', 'woman', 'female'].includes(v)) return 'F'
  if (['m', 'h', 'homme', 'masculin', 'mr', 'monsieur', 'man', 'male'].includes(v)) return 'M'
  return null
}

export function parseStatus(value: string): MembershipStatus | null {
  const v = fold(value)
  for (const [status, label] of Object.entries(STATUS_LABEL) as [MembershipStatus, string][]) {
    if (v === status || v === fold(label)) return status
  }
  if (v === 'participante' || v === 'participant e' || v === 'participante reguliere') return 'participant'
  if (v === 'visiteuse') return 'visiteur'
  if (v === 'inactive') return 'inactif'
  return null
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
export type PersonData = Omit<Person, 'id' | 'notes'> & Required<Pick<Person, 'gender' | 'tags' | 'joinedAt'>> & { notes?: string }

export interface ExistingPerson {
  id: string
  firstName: string
  lastName: string
  email: string
}

export interface AnalyzedRow extends ImportRow {
  data?: PersonData
  /** Custom fields filled in on this row. */
  custom?: { fieldId: string; columns: ValueColumns }[]
  /** Holds a value a file should not, but a fiche may: refused, unless `keepDoubtful`. */
  doubtful: boolean
}

export interface ReadFile {
  encoding: CsvEncoding
  delimiter: CsvDelimiter
  headers: string[]
  rows: string[][]
  lines: number[]
}

/** base64 → headers and data rows. Throws CsvError with a French message. */
export function readFile(base64: string): ReadFile {
  const bytes = Buffer.from(base64, 'base64')
  if (bytes.length === 0) throw new CsvError('Le fichier est vide.')
  if (bytes.length > MAX_BYTES) throw new CsvError('Le fichier dépasse 1 Mo.')
  const { text, encoding } = decodeCsv(bytes)
  // Not a text file, or a damaged one. The database refuses this character.
  if (text.includes('\0')) throw new CsvError('Le fichier contient des caractères illisibles. Enregistrez-le de nouveau en CSV (UTF-8).')
  const { delimiter, rows, lines } = parseCsv(text)
  if (rows.length === 0) throw new CsvError('Le fichier est vide.')
  const [headers, ...data] = rows
  if (data.length === 0) throw new CsvError('Le fichier ne contient que la ligne de titres.')
  if (data.length > MAX_ROWS) throw new CsvError(`Le fichier contient ${data.length} lignes : ${MAX_ROWS} au maximum par import.`)
  return { encoding, delimiter, headers: headers.map((h) => unneutralize(h.trim()).trim()), rows: data, lines: lines.slice(1) }
}

const nameKey = (p: { firstName: string; lastName: string }) => `${fold(p.firstName)}|${fold(p.lastName)}`

/**
 * Validates every row and flags probable duplicates: same e-mail, or same first
 * and last name ignoring accents and case, against existing fiches and earlier
 * rows of the file. `today` is YYYY-MM-DD (default arrival date, birthdate limit).
 * `keepDoubtful`: for an export of the app, whose fiches must all come back as they were.
 */
export function analyzeImport(
  file: Pick<ReadFile, 'rows' | 'lines'>,
  mapping: ImportMapping,
  existing: ExistingPerson[],
  options: { today: string; defaultGender?: 'F' | 'M'; custom?: CustomTarget[]; keepDoubtful?: boolean },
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

    let gender: 'F' | 'M' | undefined = options.defaultGender
    const rawGender = cell('gender')
    if (rawGender) {
      const g = parseGender(rawGender)
      if (g) gender = g
      else errors.push('Genre non reconnu (F ou M).')
    } else if (!gender) {
      errors.push('Genre non renseigné : choisissez une valeur par défaut.')
    }

    let status: MembershipStatus = 'visiteur'
    const rawStatus = cell('status')
    if (rawStatus) {
      const s = parseStatus(rawStatus)
      if (s) status = s
      else errors.push('Statut non reconnu (Membre, Participant régulier, Visiteur ou Inactif).')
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

    const tags = parseTags(cell('tags'))
    if (tags.length > 20) doubt('Tags : 20 au maximum.')
    if (tags.some((t) => t.length > 50)) doubt('Tags : 50 caractères au maximum chacun.')

    const custom = (options.custom ?? []).flatMap(({ key, fieldId, read }) => {
      const raw = cell(key)
      if (!raw) return []
      const value = read(raw)
      if ('error' in value) errors.push(value.error)
      return 'error' in value || !value.columns ? [] : [{ fieldId, columns: value.columns }]
    })

    const person = { firstName, lastName, email, phone: cell('phone'), city: cell('city'), birthdate }
    if (errors.length) return { line, status: 'error' as const, errors, person, doubtful }

    const data: PersonData = {
      ...person,
      gender: gender!,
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

    if (sameEmail) return { line, status: 'duplicate' as const, errors, person, data, custom, doubtful, duplicateOf: { ...sameEmail, reason: 'email' as const } }
    if (sameName) return { line, status: 'duplicate' as const, errors, person, data, custom, doubtful, duplicateOf: { ...sameName, reason: 'name' as const } }
    return { line, status: 'ready' as const, errors, person, data, custom, doubtful }
  })
}

const frDate = (iso?: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '')

/** Columns added after those of every fiche, in the export. */
export interface ExtraColumns {
  headers: string[]
  cellsOf: (personId: string) => string[]
}

/** The fiches as CSV: an import recognises every column. */
export function peopleCsv(people: Person[], extra: ExtraColumns): string {
  const header = [...FIELDS.map((f) => FIELD_LABEL[f]), ...extra.headers]
  const rows = people.map((p) => [
    p.firstName,
    p.lastName,
    p.gender ?? '',
    p.email,
    p.phone,
    p.address,
    p.city,
    frDate(p.birthdate),
    STATUS_LABEL[p.status],
    tagsText(p.tags ?? []),
    frDate(p.joinedAt),
    p.notes ?? '',
    ...extra.cellsOf(p.id),
  ])
  return toCsv([header, ...rows])
}
