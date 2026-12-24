import type { AssignedPart, DepartmentPart, RequestCircuit, RequestDesk } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { agendaParts, alreadySaved, availableCircuits, byNewest, decisionActions, draftProblem, inboxGroup, lostAnswers, missingRecipients, newDraft, readPages, refreshDraft, selectedPrerequisites, selectedParts, submission } from './requestUtils'

const circuit = (steps: RequestCircuit['steps'], id = 'circuit', enabled = true): RequestCircuit => ({ id, name: id, description: '', enabled, steps })
const step = (departmentId: string, questions: string[] = [], optional = false, requires: string[] = []): RequestCircuit['steps'][number] => ({ departmentId, questions, optional, requires })
const desk = (circuits: RequestCircuit[], revision = 1, recipients: Record<string, string[]> = {}): RequestDesk => ({
  revision,
  circuits,
  departments: Object.entries(recipients).map(([id, names]) => ({ id, name: id, recipients: names })),
  mine: [], inbox: [], receives: [],
})
const part = (state: DepartmentPart['state'], blocked = false): DepartmentPart => ({
  id: 'part', departmentId: 'd', departmentName: 'Département', questions: [], answers: [], state, revision: 1, blocked, history: [],
})
const assigned = (id: string, eventDate: string | undefined, state: DepartmentPart['state'] = 'accepted', title = id): AssignedPart => ({
  ...part(state), id, eventDate, title, createdAt: '2026-01-01T00:00:00Z', circuitName: 'Circuit', authorName: 'Camille',
})

describe('catalogue et brouillon', () => {
  it('ne propose que les circuits activés qui desservent le département demandé', () => {
    const circuits = [circuit([step('a')], 'a'), circuit([step('b', [], true)], 'b'), circuit([step('a')], 'off', false)]
    expect(availableCircuits(desk(circuits), 'b').map(({ id }) => id)).toEqual(['b'])
    expect(availableCircuits(desk(circuits)).map(({ id }) => id)).toEqual(['a', 'b'])
  })

  it('conserve les réponses seulement pour les questions identiques et garde la révision lue', () => {
    const original = circuit([step('required', ['Nom', 'Détail']), step('optional', ['Précision'], true)])
    const draft = newDraft(original, 4, 'optional')
    draft.title = '  Rencontre  '
    draft.eventDate = '2027-01-12'
    draft.parts[0].answers = ['Alice', 'À confirmer']
    draft.parts[1].answers = ['Accès PMR']
    const changed = circuit([step('required', ['Nom', 'Nouveau détail']), step('optional', ['Précision'], true), step('new', ['Nouvelle question'], true)])
    const refreshed = refreshDraft(draft, changed, 5)
    expect(refreshed).toMatchObject({ title: '  Rencontre  ', eventDate: '2027-01-12', revision: 5 })
    expect(refreshed.parts).toEqual([
      { departmentId: 'required', included: true, answers: ['Alice', ''] },
      { departmentId: 'optional', included: true, answers: ['Accès PMR'] },
      { departmentId: 'new', included: false, answers: [''] },
    ])
  })

  it('chaque réponse suit le texte de sa question, même déplacée ou posée deux fois', () => {
    const answered = (questions: string[], answers: string[]) => {
      const draft = newDraft(circuit([step('a', questions)]), 1)
      draft.parts[0].answers = answers
      return draft
    }
    const after = (draft: ReturnType<typeof answered>, questions: string[]) => {
      const next = refreshDraft(draft, circuit([step('a', questions)]), 2)
      return { answers: next.parts[0].answers, lost: lostAnswers(draft, next) }
    }
    const draft = answered(['Nom', 'Date', 'Nom'], ['Ana', 'Mardi', 'Bob'])
    expect(after(draft, ['Nom', 'Nom', 'Date'])).toEqual({ answers: ['Ana', 'Bob', 'Mardi'], lost: [] })
    expect(after(draft, ['Lieu', 'Nom', 'Date', 'Nom', 'Nom'])).toEqual({ answers: ['', 'Ana', 'Mardi', 'Bob', ''], lost: [] })
    expect(after(draft, ['Date', 'Nom'])).toEqual({ answers: ['Mardi', 'Ana'], lost: ['Bob'] })
    // One place left for two: the blank answer is the one dropped.
    expect(after(answered(['Nom', 'Nom'], ['', 'Bob']), ['Nom'])).toEqual({ answers: ['Bob'], lost: [] })
    expect(after(answered(['Nom', 'Nom'], ['Bob', 'Bob']), ['Nom'])).toEqual({ answers: ['Bob'], lost: ['Bob'] })
  })

  it('n’ajoute pas automatiquement un nouveau destinataire optionnel et retire un volet devenu obligatoire', () => {
    const old = circuit([step('a'), step('optional', [], true)])
    const draft = newDraft(old, 1, 'optional')
    draft.parts[1].included = false
    const next = circuit([step('a'), step('optional') , step('new', [], true)])
    expect(refreshDraft(draft, next, 2).parts.map(({ included }) => included)).toEqual([true, true, false])
  })

  it('signale un catalogue périmé, un titre vide, aucun volet ou un destinataire absent', () => {
    const c = circuit([step('a')])
    const currentDesk = desk([c], 2, { a: ['Jo'] })
    const draft = newDraft(c, 1)
    expect(draftProblem(draft, currentDesk)).toContain('catalogue a changé')
    const current = newDraft(c, 2)
    expect(draftProblem(current, currentDesk)).toContain('titre')
    current.title = 'Demande'
    current.parts[0].included = false
    expect(draftProblem(current, currentDesk)).toContain('au moins un département')
    current.parts[0].included = true
    expect(missingRecipients(current, desk([c], 2, { a: [] }))).toHaveLength(1)
    expect(draftProblem(current, desk([c], 2, { a: [] }))).toContain('destinataire disponible')
    expect(draftProblem(current, currentDesk)).toBeUndefined()
  })

  it('soumet seulement les volets inclus, en nettoyant le titre et les réponses', () => {
    const c = circuit([step('a', ['Q']), step('b', ['Q'], true)])
    const draft = newDraft(c, 3)
    draft.title = '  Repas partagé  '
    draft.eventDate = ''
    draft.parts[0].answers = ['  sans porc  ']
    draft.parts[1].included = false
    expect(selectedParts(draft).map(({ departmentId }) => departmentId)).toEqual(['a'])
    expect(submission(draft, 'id')).toEqual({ id: 'id', revision: 3, circuitId: 'circuit', title: 'Repas partagé', eventDate: undefined, parts: [{ departmentId: 'a', answers: ['sans porc'] }] })
  })

  it('ne retient comme prérequis que les volets sélectionnés', () => {
    const draft = newDraft(circuit([step('a'), step('b', [], true), step('c', [], true)]), 1)
    draft.parts[2].included = true
    expect(selectedPrerequisites(step('c', [], true, ['a', 'b', 'missing']), draft)).toEqual(['a'])
  })
})

describe('décisions, boîte de réception et agenda', () => {
  it('limite les actions selon le rôle, l’état et le blocage', () => {
    expect(decisionActions(part('clarify'), 'author')).toEqual(['reply'])
    expect(decisionActions({ ...part('clarify'), unassigned: true }, 'author')).toEqual([])
    expect(decisionActions(part('pending'), 'author')).toEqual([])
    expect(decisionActions(part('pending'), 'recipient')).toEqual(['accept', 'clarify', 'reject'])
    expect(decisionActions(part('pending', true), 'recipient')).toEqual(['clarify', 'reject'])
    expect(decisionActions(part('clarify'), 'recipient')).toEqual(['reject'])
    expect(decisionActions(part('accepted'), 'recipient')).toEqual([])
  })

  it('classe les demandes à traiter, bloquées et terminées', () => {
    expect(['pending', 'pending', 'clarify', 'accepted'].map((state, index) => inboxGroup(part(state as DepartmentPart['state'], index === 1)))).toEqual(['todo', 'waiting', 'waiting', 'done'])
  })

  it('garde à l’agenda les demandes acceptées du lundi au dimanche, triées par date puis titre', () => {
    const rows = [assigned('hors', '2027-01-18'), assigned('après', '2027-01-11'), assigned('refus', '2027-01-05', 'rejected'), assigned('z', '2027-01-07', 'accepted', 'Zèbre'), assigned('a', '2027-01-07', 'accepted', 'Aube'), assigned('sans-date', undefined)]
    expect(agendaParts(rows, '2027-01-04').map(({ id }) => id)).toEqual(['a', 'z'])
  })

  it('compare les demandes de la plus récente à la plus ancienne', () => {
    expect([{ createdAt: '2026-01-01' }, { createdAt: '2026-02-01' }].sort(byNewest).map(({ createdAt }) => createdAt)).toEqual(['2026-02-01', '2026-01-01'])
  })
})

describe('réponse perdue et demandes terminées', () => {
  it('reconnaît une décision déjà enregistrée, même si le dossier a avancé depuis', () => {
    const at = '2026-01-01T00:00:00Z'
    const saved: DepartmentPart = { ...part('pending'), revision: 2, history: [{ at, action: 'submit', text: '' }, { at, action: 'clarify', text: 'Quand ?' }, { at, action: 'reply', text: 'Mardi' }] }
    expect(alreadySaved(saved, { revision: 0, action: 'clarify', text: ' Quand ? ' })).toBe(true)
    expect(alreadySaved(saved, { revision: 1, action: 'reply', text: 'Mardi' })).toBe(true)
    expect(alreadySaved(saved, { revision: 0, action: 'clarify', text: 'Où ?' })).toBe(false)
    expect(alreadySaved(saved, { revision: 0, action: 'accept', text: '' })).toBe(false)
    expect(alreadySaved(saved, { revision: 2, action: 'accept', text: '' })).toBe(false)
  })

  it('relit ensemble les pages déjà affichées, et s’arrête à la dernière', async () => {
    const asked: (string | undefined)[] = []
    const read = async (after?: { at: string; id: string }) => {
      asked.push(after?.id)
      const n = Number(after?.id ?? 0) + 1
      return { items: [n], next: n < 3 ? { at: '2026-01-01', id: String(n) } : undefined }
    }
    expect(await readPages(read, 2)).toEqual({ items: [1, 2], next: { at: '2026-01-01', id: '2' } })
    expect(await readPages(read, 9)).toEqual({ items: [1, 2, 3], next: undefined })
    expect(asked).toEqual([undefined, '1', undefined, '1', '2'])
  })
})
