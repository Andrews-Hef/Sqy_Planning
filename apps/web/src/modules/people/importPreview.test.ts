import type { ImportPreview } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { ApiError, ConnectionError } from '../../lib/http'
import { importedHouseholds, NO_PREVIEW, previewFailed, previewReceived, validChoices } from './importPreview'

const preview: ImportPreview = { encoding: 'utf-8', delimiter: ';', headers: ['Prénom', 'Nom', 'Notes'], mapping: { firstName: 0, lastName: 1, notes: 2 }, notices: [], rows: [], counts: { ready: 1, error: 0, duplicate: 0, doubtful: 0, cutPhones: 0 }, households: [] }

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

describe('foyers d’un import', () => {
  const row = (line: number, status: 'ready' | 'duplicate') => ({ line, status, errors: [], warnings: [], person: { firstName: 'Anne', lastName: 'Leroy', email: '', phone: '', city: '' } })
  const leroy = { key: 'leroy', name: 'Leroy', lines: [2, 3], existing: [{ id: 'h1', name: 'Leroy', members: ['Marc Leroy'] }] }
  const roux = { key: 'roux', name: 'Roux', lines: [4], existing: [] }
  const data = { rows: [row(2, 'ready'), row(3, 'duplicate'), row(4, 'duplicate')], households: [leroy, roux] }

  it('ne compte que les lignes importées', () => {
    expect(importedHouseholds(data, new Set())).toEqual([{ ...leroy, lines: [2] }])
    expect(importedHouseholds(data, new Set([3, 4]))).toEqual([leroy, roux])
  })

  it('oublie un choix devenu impossible, garde « en créer un autre »', () => {
    expect(validChoices([leroy, roux], { leroy: 'h1', roux: null, autre: null })).toEqual({ leroy: 'h1' })
    expect(validChoices([leroy], { leroy: null })).toEqual({ leroy: null })
    expect(validChoices([leroy], { leroy: 'supprimé' })).toEqual({})
    expect(validChoices([leroy], {})).toEqual({})
  })
})
