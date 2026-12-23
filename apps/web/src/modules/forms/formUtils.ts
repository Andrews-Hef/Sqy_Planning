/** Forms: what the screens show and send. The API checks every rule again. */
import type { Form, FormAnswer, FormCount, FormQuestion, FormQuestionType, FormResponse, FormStatus, FormValue } from '@rassemble/shared'
import type { FormInput, FormQuestionInput, FormUpdate } from '../../lib/api'
import { changedFields, changesSince } from '../../lib/changes'
import { ApiError } from '../../lib/http'
import { plural } from '../../lib/format'
import { customErrors, customText } from '../people/customFields'
import { CUSTOM_TYPE_LABEL, formError, toInput, type OptionDraft } from '../settings/customFieldForm'

/** Same limits as the API. */
export const LIMITS = { title: 150, intro: 2000, questions: 30, question: 200, help: 300, longText: 2000 }

export const FORM_STATUS: Record<FormStatus, { label: string; tone: 'slate' | 'green' | 'amber' }> = {
  draft: { label: 'Brouillon', tone: 'amber' },
  open: { label: 'Ouvert', tone: 'green' },
  closed: { label: 'Fermé', tone: 'slate' },
}

export const QUESTION_TYPE_LABEL: Record<FormQuestionType, string> = {
  text: CUSTOM_TYPE_LABEL.text,
  long: 'Texte long',
  boolean: CUSTOM_TYPE_LABEL.boolean,
  date: CUSTOM_TYPE_LABEL.date,
  choice: 'Un seul choix',
  choices: 'Plusieurs choix',
}

export const hasChoices = (type: FormQuestionType) => type === 'choice' || type === 'choices'

/** Open to answers on `today` (YYYY-MM-DD), the last day included. An admin also loads the other forms. */
export const isOpen = (form: Form, today: string) => form.status === 'open' && (!form.deadline || today <= form.deadline)

/** An open form past its deadline reads as closed: nobody can answer it any more. */
export const statusOf = (form: Form, today: string) => (form.status === 'open' && !isOpen(form, today) ? { label: 'Date limite passée', tone: 'slate' as const } : FORM_STATUS[form.status])

export const countOf = (counts: FormCount[], formId: string) => counts.find((c) => c.formId === formId)?.responses ?? 0

// ── Editing ──

/** A question being edited: `key` identifies its line, `id` is absent until it is saved. */
export interface QuestionDraft extends Omit<FormQuestion, 'id' | 'options'> {
  key: string
  id?: string
  options: OptionDraft[]
}

export interface FormDraft {
  title: string
  intro: string
  deadline: string
  questions: QuestionDraft[]
}

export const toDraft = (form?: Form): FormDraft => ({
  title: form?.title ?? '',
  intro: form?.intro ?? '',
  deadline: form?.deadline ?? '',
  questions: form?.questions.map((q) => ({ ...q, key: q.id, options: q.options.map((o) => ({ ...o, key: o.id })) })) ?? [],
})

export const newQuestion = (key: string): QuestionDraft => ({ key, title: '', help: '', type: 'text', required: false, options: [] })

/** Swaps a line with the one before or after it. */
export function moved<T>(list: T[], index: number, direction: -1 | 1): T[] {
  const next = [...list]
  ;[next[index], next[index + direction]] = [next[index + direction], next[index]]
  return next
}

/** Why the form cannot be saved, or an empty text. */
export function draftError({ title, questions }: FormDraft): string {
  if (!title.trim()) return 'Le titre du formulaire est obligatoire.'
  for (const [i, q] of questions.entries()) {
    const problem = !q.title.trim() ? 'écrivez la question ou supprimez-la.' : hasChoices(q.type) ? formError(q.title, 'choice', q.options) : ''
    if (problem) return `Question ${i + 1} : ${problem}`
  }
  return ''
}

const toQuestion = ({ id, title, help, type, required, options }: QuestionDraft): FormQuestionInput => ({
  ...(id && { id }),
  title: title.trim(),
  help: help.trim(),
  type,
  required,
  options: hasChoices(type) ? toInput(title, 'choice', options).options : [],
})

/** What to send. An empty deadline is sent as null, to remove it. */
export const draftInput = ({ title, intro, deadline, questions }: FormDraft): FormInput => ({ title: title.trim(), intro: intro.trim(), deadline: deadline || null, questions: questions.map(toQuestion) })

/** What was changed since `form` was opened. The questions go as a whole, compared by the API with their version. */
export function formChanges(form: Form, input: FormInput): FormUpdate {
  const { questions, ...opened } = draftInput(toDraft(form))
  const { questions: next, ...fields } = input
  return { ...changesSince(opened, fields), ...changedFields({ questions }, { questions: next }), revision: form.revision }
}

/**
 * Runs a change that may erase answers. The API refuses it with the number of answers lost: it is
 * asked to the admin, then sent again with their agreement. False when they give up.
 */
export async function withLossConfirmed(action: (confirmedLoss?: number) => Promise<void>, ask: (question: string) => boolean, agreed?: number): Promise<boolean> {
  try {
    await action(agreed)
    return true
  } catch (err) {
    if (!(err instanceof ApiError) || err.loss === undefined) throw err
    return ask(`${err.message} Continuer ? Cette action est irréversible.`) && withLossConfirmed(action, ask, err.loss)
  }
}

export const removalQuestion = (form: Form, responses: number) =>
  `Supprimer le formulaire « ${form.title} » ? ${responses ? `${plural(responses, 'réponse sera effacée', 'réponses seront effacées')}.` : 'Il n’a reçu aucune réponse.'} Cette action est irréversible.`

// ── Answering ──

/** Answers being typed, by question id. */
export type AnswerValues = Record<string, FormValue | undefined>

export const valuesOf = (response?: FormResponse): AnswerValues => Object.fromEntries(response?.answers.map((a) => [a.questionId, a.value]) ?? [])

/** The value if it answers the question as it is now, or undefined: blank, or the question or its choices have changed since. */
function current({ type, options }: FormQuestion, value: FormValue | undefined): FormValue | undefined {
  if (type === 'boolean') return typeof value === 'boolean' ? value : undefined
  if (type === 'choices') {
    const chosen = Array.isArray(value) ? value.filter((id) => options.some((o) => o.id === id)) : []
    return chosen.length ? chosen : undefined
  }
  if (typeof value !== 'string' || !value.trim()) return undefined
  return type !== 'choice' || options.some((o) => o.id === value) ? value : undefined
}

/** Messages by question id; empty when the response can be sent. */
export function answerErrors(questions: FormQuestion[], values: AnswerValues): Record<string, string> {
  const missing = questions.filter((q) => q.required && current(q, values[q.id]) === undefined)
  return { ...customErrors(questions, values), ...Object.fromEntries(missing.map((q) => [q.id, 'Réponse obligatoire.'])) }
}

/** What to send: what no longer matches the questions is left out. */
export const toAnswers = (questions: FormQuestion[], values: AnswerValues): FormAnswer[] =>
  questions.flatMap((q) => {
    const value = current(q, values[q.id])
    return value === undefined ? [] : [{ questionId: q.id, value }]
  })

// ── Reading ──

/** An answer as text; empty when the question was left out. */
export function answerText(question: FormQuestion, value: FormValue | undefined): string {
  if (Array.isArray(value)) return question.options.filter((o) => value.includes(o.id)).map((o) => o.name).join(', ')
  return customText({ type: question.type === 'long' || question.type === 'choices' ? 'text' : question.type, options: question.options }, value)
}

export interface QuestionTotals {
  question: FormQuestion
  /** Number of people who answered it. */
  answered: number
  /** Per choice, or for yes and no; empty for the other types. */
  lines: { label: string; count: number }[]
}

export const totalsOf = (questions: FormQuestion[], responses: FormResponse[]): QuestionTotals[] =>
  questions.map((question) => {
    const values = responses.flatMap((r) => r.answers.filter((a) => a.questionId === question.id).map((a) => a.value))
    const count = (label: string, chosen: FormValue) => ({ label, count: values.filter((v) => (Array.isArray(v) ? v.includes(chosen as string) : v === chosen)).length })
    const lines = question.type === 'boolean' ? [count('Oui', true), count('Non', false)] : hasChoices(question.type) ? question.options.map((o) => count(o.name, o.id)) : []
    return { question, answered: values.length, lines }
  })
