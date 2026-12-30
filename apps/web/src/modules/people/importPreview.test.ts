import type { ImportPreview } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { ApiError, ConnectionError } from '../../lib/http'
import { NO_PREVIEW, previewFailed, previewReceived } from './importPreview'

const preview: ImportPreview = { encoding: 'utf-8', delimiter: ';', headers: ['Prénom', 'Nom', 'Notes'], mapping: { firstName: 0, lastName: 1, notes: 2 }, notices: [], rows: [], counts: { ready: 1, error: 0, duplicate: 0, doubtful: 0, cutPhones: 0 } }

describe('aperçu d’un import de fiches', () => {
  it('une panne ou un refus garde les colonnes choisies, sans laisser importer', () => {
    const chosen = { ...previewReceived(preview), mapping: { firstName: 0, lastName: 1, notes: null } }
    expect(previewFailed(chosen, new ConnectionError())).toMatchObject({ preview, mapping: chosen.mapping, current: false, canRetry: true, error: expect.stringContaining('ne répond pas') })
    expect(previewFailed(chosen, new ApiError('La même colonne est associée deux fois.', 400))).toMatchObject({ preview, mapping: chosen.mapping, current: false, canRetry: false })
  })

  it('se redemande après une panne dès le premier envoi, pas après le refus du fichier', () => {
    expect(previewFailed(NO_PREVIEW, new ConnectionError())).toMatchObject({ preview: null, canRetry: true })
    expect(previewFailed(NO_PREVIEW, new ApiError('Le fichier est vide.', 400))).toMatchObject({ preview: null, canRetry: false })
  })

  it('un nouvel aperçu efface l’erreur', () => {
    expect(previewReceived(preview)).toEqual({ preview, mapping: preview.mapping, current: true, error: '', canRetry: false })
  })
})
