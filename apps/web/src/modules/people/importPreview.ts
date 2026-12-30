import type { ImportHousehold, ImportMapping, ImportPreview } from '@rassemble/shared'
import { ApiError } from '../../lib/http'

/** What the import window shows of the file chosen. */
export interface PreviewState {
  /** Latest preview received. */
  preview: ImportPreview | null
  /** Columns chosen, perhaps after `preview`. */
  mapping?: ImportMapping
  /** False once the latest request failed: `preview` no longer tells what would be created, only the columns of the file. */
  current: boolean
  error: string
  /** The API did not answer: asking the same thing again may work. */
  canRetry: boolean
}

export const NO_PREVIEW: PreviewState = { preview: null, current: false, error: '', canRetry: false }

export const previewReceived = (preview: ImportPreview): PreviewState => ({ preview, mapping: preview.mapping, current: true, error: '', canRetry: false })

/** Refused, or no answer: the columns chosen stay, to be corrected or sent again. */
export const previewFailed = (state: PreviewState, err: Error): PreviewState => ({ ...state, current: false, error: err.message, canRetry: !(err instanceof ApiError) || err.status >= 500 })

/** By key of the file's household: the one to join, or null for a new one. */
export type HouseholdChoices = Record<string, string | null>

/** The households the import will fill: those of the rows really imported, with only these rows. */
export function importedHouseholds({ households, rows }: Pick<ImportPreview, 'households' | 'rows'>, include: Set<number>): ImportHousehold[] {
  const imported = new Set(rows.filter((r) => r.status === 'ready' || (r.status === 'duplicate' && include.has(r.line))).map((r) => r.line))
  return households.map((h) => ({ ...h, lines: h.lines.filter((l) => imported.has(l)) })).filter((h) => h.lines.length > 0)
}

/** The choices still possible, for the households that need one. One chosen earlier may have been deleted or renamed. */
export const validChoices = (households: ImportHousehold[], choices: HouseholdChoices): HouseholdChoices =>
  Object.fromEntries(
    households.flatMap(({ key, existing }) => {
      const choice = choices[key]
      const possible = existing.length > 0 && (choice === null || existing.some((h) => h.id === choice))
      return possible ? [[key, choice]] : []
    }),
  )
