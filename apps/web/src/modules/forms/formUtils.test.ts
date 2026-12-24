import type { Form, FormQuestion, FormResponse } from '@rassemble/shared'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../lib/http'
import { answerErrors, answerText, draftError, draftInput, formChanges, isOpen, moved, newQuestion, removalQuestion, statusOf, toAnswers, toDraft, totalsOf, valuesOf, withLossConfirmed } from './formUtils'

const question = (id: string, patch: Partial<FormQuestion> = {}): FormQuestion => ({ id, title: `Titre ${id}`, help: '', type: 'text', required: false, options: [], ...patch })
const DAYS = [{ id: 'sam', name: 'Samedi' }, { id: 'dim', name: 'Dimanche' }]
const QUESTIONS = [question('nom'), question('oui', { type: 'boolean' }), question('jour', { type: 'date' }), question('un', { type: 'choice', options: DAYS }), question('des', { type: 'choices', options: DAYS })]
const form: Form = { id: 'f', title: 'Repas', intro: '', status: 'open', revision: 1, questions: QUESTIONS, createdAt: '2026-12-01T10:00:00Z' }
const response = (answers: Record<string, FormResponse['answers'][number]['value']>): FormResponse => ({ formId: 'f', personId: 'p', createdAt: '', updatedAt: '', answers: Object.entries(answers).map(([questionId, value]) => ({ questionId, value })) })

describe('état', () => {
  it('ouvert jusqu’à la date limite incluse', () => {
    expect(isOpen({ ...form, deadline: '2026-12-22' }, '2026-12-22')).toBe(true)
    expect(isOpen({ ...form, deadline: '2026-12-22' }, '2026-12-23')).toBe(false)
    expect(isOpen({ ...form, status: 'draft' }, '2026-12-22')).toBe(false)
    expect(statusOf({ ...form, deadline: '2026-12-22' }, '2026-12-23').label).toBe('Date limite passée')
    expect(statusOf({ ...form, status: 'closed', deadline: '2026-12-22' }, '2026-12-23').label).toBe('Fermé')
  })
})

describe('édition', () => {
  it('repart du formulaire, garde les identifiants et envoie null sans date limite', () => {
    expect(draftInput(toDraft(form))).toEqual({ title: 'Repas', intro: '', deadline: null, questions: QUESTIONS })
    expect(draftInput(toDraft()).questions).toEqual([])
  })

  it('seul ce qui a changé part, les questions sans valeur d’ouverture', () => {
    const input = draftInput(toDraft(form))
    expect(formChanges(form, input)).toEqual({ previous: {}, revision: 1 })
    expect(formChanges(form, { ...input, title: 'Fête', deadline: '2027-01-05' })).toEqual({ title: 'Fête', deadline: '2027-01-05', previous: { title: 'Repas', deadline: null }, revision: 1 })
    const questions = [...input.questions].reverse()
    expect(formChanges({ ...form, revision: 4 }, { ...input, questions })).toEqual({ questions, previous: {}, revision: 4 })
  })

  it('une question qui n’est plus à choix perd ses choix ; une ligne vide est ignorée', () => {
    const [q] = toDraft({ ...form, questions: [QUESTIONS[3]] }).questions
    expect(draftInput({ ...toDraft(form), questions: [{ ...q, type: 'text' }] }).questions[0].options).toEqual([])
    expect(draftInput({ ...toDraft(form), questions: [{ ...q, options: [...q.options, { key: 'x', name: ' ' }] }] }).questions[0].options).toEqual(DAYS)
  })

  it('dit quelle question corriger', () => {
    const draft = toDraft(form)
    expect(draftError(draft)).toBe('')
    expect(draftError({ ...draft, title: ' ' })).toContain('titre')
    expect(draftError({ ...draft, questions: [...draft.questions, newQuestion('k')] })).toBe('Question 6 : écrivez la question ou supprimez-la.')
    expect(draftError({ ...draft, questions: [{ ...newQuestion('k'), title: 'Jour', type: 'choices' }] })).toBe('Question 1 : Ajoutez au moins un choix.')
  })

  it('déplace une ligne', () => {
    expect(moved(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c'])
    expect(moved(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b'])
  })
})

describe('réponses perdues', () => {
  const refusal = (loss: number) => new ApiError(`${loss} réponses effacées.`, 409, loss)

  it('demande, puis renvoie avec le nombre accepté ; redemande s’il a changé', async () => {
    const action = vi.fn<(n?: number) => Promise<void>>().mockRejectedValueOnce(refusal(2)).mockRejectedValueOnce(refusal(3)).mockResolvedValue()
    const ask = vi.fn(() => true)
    expect(await withLossConfirmed(action, ask)).toBe(true)
    expect(action.mock.calls).toEqual([[undefined], [2], [3]])
    expect(ask.mock.calls).toEqual([['2 réponses effacées. Continuer ? Cette action est irréversible.'], ['3 réponses effacées. Continuer ? Cette action est irréversible.']])
  })

  it('un refus n’envoie rien de plus ; une autre erreur est transmise sans question', async () => {
    const action = vi.fn(() => Promise.reject(refusal(2)))
    expect(await withLossConfirmed(action, () => false)).toBe(false)
    expect(action).toHaveBeenCalledTimes(1)
    const ask = vi.fn(() => true)
    await expect(withLossConfirmed(() => Promise.reject(new ApiError('Non', 409)), ask)).rejects.toThrow('Non')
    expect(ask).not.toHaveBeenCalled()
  })

  it('la suppression annonce le nombre', () => {
    expect(removalQuestion(form, 1)).toContain('1 réponse sera effacée.')
    expect(removalQuestion(form, 4)).toContain('4 réponses seront effacées.')
    expect(removalQuestion(form, 0)).toContain('aucune réponse')
  })
})

describe('réponse', () => {
  it('« non » est une réponse ; un texte blanc ou une liste vide n’en sont pas', () => {
    const required = QUESTIONS.map((q) => ({ ...q, required: true }))
    expect(Object.keys(answerErrors(required, { nom: ' ', oui: false, jour: '2027-01-01', un: 'sam', des: [] }))).toEqual(['nom', 'des'])
    expect(answerErrors(QUESTIONS, {})).toEqual({})
    expect(answerErrors(QUESTIONS, { jour: '0027-01-01' })).toEqual({ jour: 'Choisissez une date entre 1900 et 2100.' })
  })

  it('n’envoie que les questions remplies qui existent encore', () => {
    expect(toAnswers(QUESTIONS, { nom: '', oui: false, un: 'retiré', des: ['dim', 'retiré'], retirée: 'x' })).toEqual([{ questionId: 'oui', value: false }, { questionId: 'des', value: ['dim'] }])
    expect(toAnswers([question('q', { type: 'boolean' })], { q: 'tapé avant le changement' })).toEqual([])
    expect(answerErrors([{ ...QUESTIONS[3], required: true }], { un: 'retiré' })).toEqual({ un: 'Réponse obligatoire.' })
    expect(valuesOf(response({ nom: 'Ana', des: ['sam'] }))).toEqual({ nom: 'Ana', des: ['sam'] })
  })

  it('se lit en texte', () => {
    expect(QUESTIONS.map((q) => answerText(q, { nom: 'Ana', oui: false, jour: '2027-01-01', un: 'dim', des: ['dim', 'sam'] }[q.id]))).toEqual(['Ana', 'Non', '1er janvier 2027', 'Dimanche', 'Samedi, Dimanche'])
    expect(answerText(QUESTIONS[0], undefined)).toBe('')
  })
})

it('totaux par choix, zéro compris', () => {
  const totals = totalsOf(QUESTIONS, [response({ nom: 'Ana', oui: false, un: 'sam', des: ['sam', 'dim'] }), response({ oui: true, des: ['dim'] }), response({})])
  expect(totals.map((t) => [t.question.id, t.answered, t.lines.map((l) => `${l.label} ${l.count}`)])).toEqual([
    ['nom', 1, []],
    ['oui', 2, ['Oui 1', 'Non 1']],
    ['jour', 0, []],
    ['un', 1, ['Samedi 1', 'Dimanche 0']],
    ['des', 2, ['Samedi 1', 'Dimanche 2']],
  ])
})
