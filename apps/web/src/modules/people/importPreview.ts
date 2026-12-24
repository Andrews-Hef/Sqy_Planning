import type { ImportMapping, ImportPreview } from '@rassemble/shared'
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
