import 'reflect-metadata'
import { HEADERS_METADATA } from '@nestjs/common/constants'
import { DepartmentRequestsController } from '../department-requests/department-requests.controller'
import { randomUUID } from 'node:crypto'
import type { RequestDecision, RequestSettings, RequestState, RequestSubmission } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { createValidationPipe } from '../common/validation.pipe'
import { RequestSettingsDto, RequestSubmissionDto } from '../department-requests/dto'
import { blocked, checkSettings, decide, emptySettings, preparation } from '../department-requests/rules'

const fixture = (): RequestSettings => ({
  revision: 1,
  departments: [
    { id: 'salle', name: 'Salles', recipientIds: ['u1'] },
    { id: 'technique', name: 'Technique', recipientIds: ['u2'] },
    { id: 'communication', name: 'Communication', recipientIds: ['u3'] },
  ],
  circuits: [{
    id: 'rencontre', name: 'Rencontre', enabled: true, description: '',
    steps: [
      { departmentId: 'salle', optional: false, requires: [], questions: ['Quand ?'] },
      { departmentId: 'technique', optional: true, requires: ['salle'], questions: ['Quel matériel ?'] },
      { departmentId: 'communication', optional: true, requires: ['salle', 'technique'], questions: ['Quel texte ?'] },
    ],
  }],
})
const submission = (): RequestSubmission => ({
  id: randomUUID(), revision: 1, title: 'Une rencontre', circuitId: 'rencontre',
  parts: [{ departmentId: 'salle', answers: ['Demain'] }, { departmentId: 'communication', answers: ['Bienvenue'] }],
})

describe('configuration des demandes aux départements', () => {
  it.each(['desk', 'settings'] as const)('interdit la mise en cache des données privées de %s', (handler) => {
    expect(Reflect.getMetadata(HEADERS_METADATA, DepartmentRequestsController.prototype[handler])).toContainEqual({ name: 'cache-control', value: 'no-store' })
  })

  it('aucun circuit actif initial, les brouillons sans destinataire restent possibles', () => {
    expect(emptySettings()).toEqual({ revision: 0, departments: [], circuits: [] })
    const config = fixture()
    config.departments[0].recipientIds = []
    config.circuits[0].enabled = false
    config.circuits[0].steps = []
    expect(() => checkSettings(config)).not.toThrow()
    config.circuits[0].enabled = true
    expect(() => checkSettings(config)).toThrow('au moins une étape')
  })

  it('refuse les références invalides, les doublons et les cycles même dans un brouillon', () => {
    const config = fixture()
    expect(() => checkSettings(config)).not.toThrow()
    config.circuits[0].enabled = false
    config.circuits[0].steps[0].requires = ['communication']
    expect(() => checkSettings(config)).toThrow('boucle')
    config.circuits[0].steps[0].requires = ['salle']
    expect(() => checkSettings(config)).toThrow('boucle')
    config.circuits[0].steps[0].requires = ['absent']
    expect(() => checkSettings(config)).toThrow('même circuit')
    config.circuits[0].steps[0].requires = []
    config.circuits[0].steps[0].questions = ['Texte', 'TÉXTE']
    expect(() => checkSettings(config)).toThrow('deux fois')
    config.circuits[0].steps[0].questions = []
    config.departments[1].name = 'SÂLLES'
    expect(() => checkSettings(config)).toThrow('même nom')
    config.departments[1].name = 'Technique'
    config.departments.pop()
    expect(() => checkSettings(config)).toThrow('n’existe plus')
  })

  it('valide les textes et listes imbriqués dans le pipe commun', async () => {
    const pipe = createValidationPipe()
    const settings = { type: 'body' as const, metatype: RequestSettingsDto }
    const submit = { type: 'body' as const, metatype: RequestSubmissionDto }
    const config = fixture()
    await expect(pipe.transform(config, settings)).resolves.toMatchObject(config)
    await expect(pipe.transform({ ...config, departments: [[config.departments[0]]] }, settings)).rejects.toThrow()
    await expect(pipe.transform({ ...config, departments: [{ ...config.departments[0], recipientIds: [null] }] }, settings)).rejects.toThrow()
    await expect(pipe.transform({ ...config, circuits: [{ ...config.circuits[0], steps: [{ ...config.circuits[0].steps[0], questions: ['  '] }] }] }, settings)).rejects.toThrow()
    await expect(pipe.transform({ ...submission(), eventDate: '2030-02-30' }, submit)).rejects.toThrow()
    await expect(pipe.transform({ ...submission(), eventDate: '2030-02-28T00:00:00Z' }, submit)).rejects.toThrow()
    await expect(pipe.transform({ ...submission(), title: '  ' }, submit)).rejects.toThrow()
    await expect(pipe.transform({ ...submission(), title: '  Une rencontre  ' }, submit)).resolves.toMatchObject({ title: 'Une rencontre' })
  })
})

describe('règles d’envoi et de décision', () => {
  const active = new Set(['u1', 'u2', 'u3'])

  it('ignore les étapes facultatives absentes et conserve les questions, destinataires et dépendances des étapes choisies', () => {
    const config = fixture()
    expect(preparation(config, submission(), active, 'u0')).toEqual({
      circuitName: 'Rencontre',
      parts: [
        { position: 0, departmentId: 'salle', departmentName: 'Salles', questions: ['Quand ?'], answers: ['Demain'], requires: [], recipientIds: ['u1'] },
        { position: 1, departmentId: 'communication', departmentName: 'Communication', questions: ['Quel texte ?'], answers: ['Bienvenue'], requires: ['salle'], recipientIds: ['u3'] },
      ],
    })
  })

  it('refuse l’ancienne version, une liste de volets incohérente, l’auto-destination et les comptes indisponibles', () => {
    const config = fixture()
    const request = submission()
    expect(() => preparation(config, { ...request, revision: 0 }, active, 'u0')).toThrow('Rechargez')
    expect(() => preparation(config, { ...request, parts: [request.parts[1]] }, active, 'u0')).toThrow('obligatoires')
    expect(() => preparation(config, { ...request, parts: [request.parts[0], request.parts[0]] }, active, 'u0')).toThrow('invalide')
    expect(() => preparation(config, { ...request, parts: [...request.parts, { departmentId: 'autre', answers: [] }] }, active, 'u0')).toThrow('invalide')
    expect(() => preparation(config, { ...request, parts: [{ ...request.parts[0], answers: [] }] }, active, 'u0')).toThrow('questions')
    expect(() => preparation(config, request, active, 'u1')).toThrow('Aucun destinataire')
    expect(() => preparation(config, request, new Set(['u3']), 'u0')).toThrow('Aucun destinataire')
  })

  it('bloque seulement l’acceptation, et exige les versions, les auteurs et les états attendus', () => {
    const part = (state: RequestState = 'pending') => ({ state, revision: 0, requires: ['salle'] })
    const decision = (action: RequestDecision['action'], text = 'Un texte'): RequestDecision => ({ action, revision: 0, text })
    expect(blocked(part(), [{ departmentId: 'salle', state: 'rejected' }])).toBe(true)
    expect(blocked(part(), [{ departmentId: 'salle', state: 'accepted' }])).toBe(false)
    expect(() => decide(part(), decision('accept'), false, true)).toThrow('d’abord')
    expect(decide(part(), decision('clarify'), false, true)).toBe('clarify')
    expect(decide(part(), decision('reject'), false, true)).toBe('rejected')
    expect(() => decide(part(), decision('accept'), true, false)).toThrow('propre demande')
    expect(() => decide(part('clarify'), decision('reply'), false, false)).toThrow('Seul l’auteur')
    expect(decide(part('clarify'), decision('reply'), true, true)).toBe('pending')
    expect(() => decide(part(), decision('reject', ''), false, false)).toThrow('texte')
    expect(() => decide(part(), { ...decision('accept'), revision: 1 }, false, false)).toThrow('Rechargez')
    expect(() => decide(part('withdrawn'), decision('accept'), false, false)).toThrow('attente')
  })
})
