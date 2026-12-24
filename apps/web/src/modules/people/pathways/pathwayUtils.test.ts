import type { Pathway, PathwayFollowUp } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { around, draftError, dueDay, going, isLate, over, removedSteps, toInput, toRemoved, toStepDrafts } from './pathwayUtils'

const pathway: Pathway = { id: 'v', name: 'Accueil', steps: [{ id: 'a', name: 'Contact', days: 7 }, { id: 'b', name: 'Repas' }, { id: 'c', name: 'Bilan', days: 1 }] }
const followUp = (id: string, patch: Partial<PathwayFollowUp> = {}): PathwayFollowUp => ({ id, pathwayId: 'v', personId: id, stepId: 'a', enteredAt: '2026-12-01T10:00:00.000Z', events: [], ...patch })
const ids = (list: PathwayFollowUp[]) => list.map((f) => f.id)

describe('délai d’une étape', () => {
  it('en retard à partir du lendemain du dernier jour', () => {
    const f = followUp('f')
    expect(dueDay(f, pathway, 'Europe/Paris')).toBe('2026-12-08')
    expect(isLate(f, pathway, '2026-12-08', 'Europe/Paris')).toBe(false)
    expect(isLate(f, pathway, '2026-12-09', 'Europe/Paris')).toBe(true)
  })

  it('le jour d’entrée est celui de l’église', () => {
    const f = followUp('f', { enteredAt: '2026-12-01T23:30:00.000Z' })
    expect(dueDay(f, pathway, 'Europe/Paris')).toBe('2026-12-09')
    expect(dueDay(f, pathway, 'America/Martinique')).toBe('2026-12-08')
  })

  it('jamais en retard sans délai, ni une fois le suivi fini', () => {
    expect(isLate(followUp('f', { stepId: 'b' }), pathway, '2030-01-01', 'Europe/Paris')).toBe(false)
    expect(isLate(followUp('f', { outcome: 'stopped' }), pathway, '2030-01-01', 'Europe/Paris')).toBe(false)
  })
})

describe('place dans le parcours', () => {
  it('étape d’avant et d’après', () => {
    expect(around(followUp('f'), pathway)).toEqual({ previous: undefined, next: pathway.steps[1] })
    expect(around(followUp('f', { stepId: 'c' }), pathway)).toEqual({ previous: pathway.steps[1], next: undefined })
    expect(around(followUp('f', { stepId: undefined }), pathway)).toEqual({})
  })

  it('en cours, la plus ancienne d’abord ; finis, le dernier d’abord', () => {
    const list = [followUp('x', { enteredAt: '2026-12-03T10:00:00.000Z' }), followUp('y'), followUp('p', { outcome: 'completed', endedAt: '2026-12-02T10:00:00.000Z' }), followUp('q', { outcome: 'stopped', endedAt: '2026-12-04T10:00:00.000Z' })]
    expect(ids(going(list))).toEqual(['y', 'x'])
    expect(ids(over(list))).toEqual(['q', 'p'])
  })
})

describe('modifier les étapes', () => {
  const steps = toStepDrafts(pathway)
  const people = [followUp('1', { stepId: 'b' }), followUp('2', { stepId: 'b' }), followUp('3', { stepId: 'b', outcome: 'stopped' })]
  const left = [steps[0], steps[2]]

  it('une étape occupée demande où vont ses personnes', () => {
    const removed = removedSteps(pathway, left, people)
    expect(removed).toEqual([{ step: pathway.steps[1], people: 2 }])
    expect(draftError('Accueil', left, removed, {})).toBe('Choisissez dans quelle étape déplacer 2 personnes de « Repas ».')
    // Chosen, then removed as well.
    expect(draftError('Accueil', left, removed, { b: 'gone' })).toMatch('Choisissez')
    expect(draftError('Accueil', left, removed, { b: 'a' })).toBe('')
    expect(toInput(' Accueil ', left)).toEqual({ name: 'Accueil', steps: [pathway.steps[0], pathway.steps[2]] })
    expect(toRemoved(removed, { b: 'a' }, left)).toEqual([{ stepId: 'b', toStepId: 'a' }])
  })

  it('une étape vide part sans question', () => {
    expect(draftError('Accueil', left, removedSteps(pathway, left, []), {})).toBe('')
  })

  it.each([
    ['', steps, 'Le nom du parcours'],
    ['X', [], 'au moins une étape'],
    ['X', [{ id: 'n', name: ' ', days: '' }], 'Étape 1 : écrivez son nom'],
    ['X', [...steps, { id: 'n', name: 'répas', days: '' }], 'deux fois'],
    ['X', [{ id: 'n', name: 'N', days: '0' }], 'de 1 à 365'],
    ['X', [{ id: 'n', name: 'N', days: '2.5' }], 'de 1 à 365'],
  ])('refuse « %s »', (name, list, message) => {
    expect(draftError(name, list, [], {})).toMatch(message)
  })
})
