import type { RequestCircuit, RequestSettings, RequestStep } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { accessChanges, activeRecipients, editSettings, hasChanges, rebaseDraft, removeStep, settingsChanges, settingsProblem, trimSettings, wouldCreateCycle } from './requestSettingsRules'

function step(departmentId: string, requires: string[] = [], optional = false): RequestStep {
  return { departmentId, questions: [], optional, requires }
}

function example(): RequestSettings {
  return {
    revision: 1,
    departments: [
      { id: 'a', name: 'Diacres', recipientIds: ['u1', 'u2'] },
      { id: 'b', name: 'Technique', recipientIds: [] },
      { id: 'c', name: 'Communication', recipientIds: ['u3'] },
    ],
    circuits: [{ id: 'r', name: 'Rencontre', description: '', enabled: true, steps: [step('a'), step('b'), step('c', ['a', 'b'], true)] }],
  }
}

describe('Configuration des demandes', () => {
  it('accepts parallel prerequisites and optional steps', () => {
    const settings = example()
    expect(settingsProblem(settings)).toBeUndefined()
    expect(wouldCreateCycle(settings.circuits[0].steps, 'a', 'b')).toBe(false)
  })

  it('prevents direct and transitive cycles, including disabled circuits', () => {
    const settings = example()
    const circuit = settings.circuits[0]
    circuit.enabled = false
    circuit.steps = [step('a', ['b']), step('b', ['c']), step('c')]
    expect(wouldCreateCycle(circuit.steps, 'c', 'a')).toBe(true)
    expect(wouldCreateCycle(circuit.steps, 'c', 'c')).toBe(true)
    expect(wouldCreateCycle(circuit.steps, 'a', 'c')).toBe(false)
    circuit.steps[2].requires.push('a')
    expect(settingsProblem(settings)).toMatch(/dépendances/)
  })

  it('removes dependencies when an administrator deletes an associated step', () => {
    const circuit: RequestCircuit = example().circuits[0]
    expect(removeStep(circuit, 'b').steps).toEqual([step('a'), step('c', ['a'], true)])
    expect(circuit.steps[2].requires).toEqual(['a', 'b'])
  })

  it('requires an enabled circuit to have a step and permits unfinished disabled circuits', () => {
    const settings = example()
    settings.circuits[0].steps = []
    expect(settingsProblem(settings)).toMatch(/au moins une étape/)
    settings.circuits[0].enabled = false
    expect(settingsProblem(settings)).toBeUndefined()
  })

  it('requires distinct non-empty names and questions and validates cross-tab references', () => {
    const settings = example()
    settings.departments[1].name = '  DIÂCRES '
    expect(settingsProblem(settings)).toMatch(/noms des départements/)
    settings.departments[1].name = 'Technique'
    settings.circuits[0].steps[0].questions = [' Quand ? ', 'QUAND ?']
    expect(settingsProblem(settings)).toMatch(/questions.*distinctes/)
    settings.circuits[0].steps[0].questions = ['  ']
    expect(settingsProblem(settings)).toMatch(/Complétez les questions/)
    settings.circuits[0].steps[0].questions = []
    settings.departments = settings.departments.slice(1)
    expect(settingsProblem(settings)).toMatch(/département.*retiré/)
  })

  it('filters active recipients and warns about access changes and disabled circuits', () => {
    const base = example()
    const draft = example()
    draft.departments[0].recipientIds = ['u2']
    draft.circuits[0].enabled = false
    expect(activeRecipients(base.departments[0], new Set(['u1', 'u3']))).toEqual(['u1'])
    expect(accessChanges(base, draft)).toEqual([
      expect.stringMatching(/destinataires retirés/),
      expect.stringMatching(/désactivés/),
    ])
    expect(accessChanges(base, base)).toEqual([])
  })

  it('keeps unsaved input and the original revision after a concurrent update', () => {
    const original = example()
    const draft = editSettings(undefined, original, (settings) => ({
      ...settings, departments: settings.departments.map((department) => ({ ...department, name: `${department.name} équipe` })),
    }))
    const incoming = { ...example(), revision: 2, circuits: [] }
    const continued = editSettings(draft, incoming, (settings) => ({
      ...settings, circuits: [{ ...settings.circuits[0], name: '  Autre rencontre  ' }],
    }))
    expect(continued.base).toBe(original)
    expect(continued.value.revision).toBe(1)
    expect(continued.value.departments[0].name).toBe('Diacres équipe')
    expect(trimSettings(continued.value).circuits[0].name).toBe('Autre rencontre')
    expect(hasChanges(draft)).toBe(true)
    expect(hasChanges({ base: original, value: { ...original, revision: 3 } })).toBe(false)
  })
})

describe('Réglages modifiés à plusieurs', () => {
  /** As the API gives them: each element with the revision that last changed it. */
  const saved = (revision = 1): RequestSettings => {
    const { departments, circuits } = example()
    return { revision, departments: departments.map((d) => ({ ...d, revision: 1 })), circuits: circuits.map((c) => ({ ...c, revision: 1 })) }
  }
  const rename = (settings: RequestSettings, id: string, name: string, revision?: number): RequestSettings => ({
    ...settings, departments: settings.departments.map((d) => d.id === id ? { ...d, name, revision: revision ?? d.revision } : d),
  })
  const NOTHING = { departments: [], circuits: [], removedDepartments: [], removedCircuits: [] }

  it('n’envoie que les éléments ajoutés, changés ou retirés', () => {
    const base = saved()
    const value = rename(base, 'a', ' Diaconat ')
    expect(settingsChanges({ base, value })).toEqual({ ...NOTHING, departments: [{ ...base.departments[0], name: 'Diaconat' }] })
    expect(settingsChanges({ base, value: { ...base, circuits: [] } })).toEqual({ ...NOTHING, removedCircuits: [{ id: 'r', revision: 1 }] })
    expect(settingsChanges({ base, value: rename(base, 'a', 'Diacres  ') })).toEqual(NOTHING)
  })

  it('un autre admin change autre chose : le brouillon continue sur ses réglages', () => {
    const base = saved()
    const draft = { base, value: { ...rename(base, 'a', 'Diaconat '), departments: [...rename(base, 'a', 'Diaconat ').departments, { id: 'n', name: 'Accueil', recipientIds: [] }], circuits: [] } }
    const latest = rename(saved(2), 'b', 'Son', 2)
    const next = rebaseDraft(draft, latest)
    expect(next?.base).toBe(latest)
    // As typed: the space stays while writing.
    expect(next?.value.departments.map((d) => d.name)).toEqual(['Diaconat ', 'Son', 'Communication', 'Accueil'])
    expect(next?.value.circuits).toEqual([])
    expect(settingsChanges(next!)).toMatchObject({ departments: [{ id: 'a', revision: 1 }, { id: 'n' }], removedCircuits: [{ id: 'r', revision: 1 }] })
  })

  it('un autre admin change ou retire le même élément : conflit', () => {
    const base = saved()
    const draft = { base, value: rename(base, 'a', 'Diaconat') }
    const latest = saved(2)
    expect(rebaseDraft(draft, rename(latest, 'a', 'Diacres et diaconesses', 2))).toBeUndefined()
    expect(rebaseDraft(draft, { ...latest, departments: latest.departments.slice(1) })).toBeUndefined()
    const removing = { base, value: { ...base, circuits: [] } }
    expect(rebaseDraft(removing, { ...latest, circuits: [{ ...latest.circuits[0], name: 'Autre', revision: 2 }] })).toBeUndefined()
  })

  it('réponse perdue : ce qui est déjà enregistré n’est plus un changement', () => {
    const base = saved()
    const value = { ...rename(base, 'a', 'Diaconat'), circuits: [] }
    const latest = { ...rename(saved(2), 'a', 'Diaconat', 2), circuits: [] }
    const next = rebaseDraft({ base, value }, latest)
    expect(next && hasChanges(next)).toBe(false)
  })
})
