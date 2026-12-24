/**
 * Formulaires : règles pures. Les valeurs et les choix suivent celles des champs personnalisés
 * (people/custom-fields.ts) ; l'écriture en base est dans forms.controller.ts.
 */
import type { AuthUser, CustomFieldType, Form, FormAnswer, FormQuestion, FormQuestionType } from '@rassemble/shared'
import { can } from '../auth/decorators'
import { APP_TIME_ZONE } from '../calendar/rules'
import type { FormAnswer as AnswerRow, Prisma } from '../generated/prisma/client'
import { toCsv } from '../people/csv'
import { FIELD_TYPES, optionsRefusal, readInput, readText, toCustomValue, valueText, type ValueColumns } from '../people/custom-fields'
import { tagsText } from '../people/import'

export const QUESTION_TYPES = [...FIELD_TYPES, 'long', 'choices'] as const satisfies FormQuestionType[]
export const QUESTIONS_MAX = 30
export const LONG_TEXT_MAX = 2000

/** A question as the admin sends it: without an id, or with a new one, it is added. */
export interface QuestionInput {
  id?: string
  title: string
  help?: string
  type: FormQuestionType
  required: boolean
  options?: { id?: string; name: string }[]
}

/** The type of custom field that follows the same rules, for its choices and for its text. */
const baseType = (type: FormQuestionType): CustomFieldType => (type === 'choices' ? 'choice' : type === 'long' ? 'text' : type)

/** Open to answers on `day` (YYYY-MM-DD), the last day included. */
export const isOpenOn = (form: Pick<Form, 'status' | 'deadline'>, day: string) => form.status === 'open' && (!form.deadline || day <= form.deadline)

/** The forms a user may load: every one for an admin, those of isOpenOn() for a member. */
export const formsWhere = (user: AuthUser, day: string): Prisma.FormWhereInput =>
  can(user, 'forms') ? {} : { status: 'open', OR: [{ deadline: null }, { deadline: { gte: new Date(day) } }] }

/** Why nobody can answer today a form that has been opened, or null. */
export function answerRefusal(form: Pick<Form, 'status' | 'deadline'>, day: string): string | null {
  if (isOpenOn(form, day)) return null
  return form.status === 'open' ? 'La date limite pour répondre est passée.' : 'Ce formulaire est fermé : il n’accepte plus de réponse.'
}

/** Why a form cannot be opened today, or null. */
export function openingRefusal(form: Pick<Form, 'questions' | 'deadline'>, day: string): string | null {
  if (!form.questions.length) return 'Ajoutez au moins une question avant d’ouvrir le formulaire.'
  return form.deadline && form.deadline < day ? 'La date limite est passée : changez-la avant d’ouvrir le formulaire.' : null
}

const hasDuplicate = (ids: (string | undefined)[]) => {
  const given = ids.filter((id) => id !== undefined)
  return new Set(given).size < given.length
}

/** Why these questions cannot be saved, or null. */
export function questionsRefusal(questions: QuestionInput[]): string | null {
  if (hasDuplicate(questions.map((q) => q.id)) || hasDuplicate(questions.flatMap((q) => (q.options ?? []).map((o) => o.id)))) return 'La liste des questions contient un doublon.'
  for (const { title, type, options = [] } of questions) {
    const refusal = optionsRefusal(baseType(type), options)
    if (refusal) return `« ${title} » : ${refusal}`
  }
  return null
}

/** Why the types cannot change, or null. `answered`: the form already has a response. */
export function typeRefusal(before: FormQuestion[], after: QuestionInput[], answered: boolean): string | null {
  const changed = answered && before.find((q) => after.some((a) => a.id === q.id && a.type !== q.type))
  return changed ? `« ${changed.title} » : le type d’une question ne change plus après la première réponse. Ajoutez plutôt une nouvelle question.` : null
}

export const sameQuestions = (before: FormQuestion[], after: QuestionInput[]) =>
  JSON.stringify(before.map((q) => [q.id, q.title, q.help, q.type, q.required, q.options.map((o) => [o.id, o.name])])) ===
  JSON.stringify(after.map((q) => [q.id, q.title, q.help ?? '', q.type, q.required, (q.options ?? []).map((o) => [o.id, o.name])]))

interface Loss {
  label: string
  count: number
}

/** The answers erased by a change of the questions. `uses`: number of responses by question id and by choice id. */
export function lossesOf(before: FormQuestion[], after: QuestionInput[], uses: ReadonlyMap<string, number>): Loss[] {
  const losses = before.flatMap((q): Loss[] => {
    const kept = after.find((a) => a.id === q.id)
    if (!kept) return [{ label: `question « ${q.title} »`, count: uses.get(q.id) ?? 0 }]
    const removed = q.options.filter((o) => !kept.options?.some((k) => k.id === o.id))
    return removed.map((o) => ({ label: `choix « ${o.name} » de « ${q.title} »`, count: uses.get(o.id) ?? 0 }))
  })
  return losses.filter((l) => l.count > 0)
}

export const responsesText = (n: number) => `${n} réponse${n > 1 ? 's' : ''}`

export const lossText = (losses: Loss[]) => `Ce changement efface des réponses déjà données : ${losses.map((l) => `${l.label} (${responsesText(l.count)})`).join(', ')}.`

export type AnswerColumns = ValueColumns & { questionId: string }

/** What to store for one answer: a line per ticked choice, a single one for the other types, none when it is empty. */
function readAnswer({ title, type, options }: FormQuestion, value: unknown): { lines: ValueColumns[] } | { error: string } {
  if (type === 'long') {
    const text = readText(value, LONG_TEXT_MAX, true)
    return 'reason' in text ? { error: `${title} : ${text.reason}.` } : { lines: text.columns ? [text.columns] : [] }
  }
  if (type === 'choices') {
    const refused = { error: `${title} : liste de choix attendue.` }
    if (!Array.isArray(value) || value.length > options.length) return refused
    const lines: ValueColumns[] = []
    for (const id of new Set<unknown>(value)) {
      const read = readInput({ name: title, type: 'choice', options }, id)
      if ('error' in read) return read
      if (!read.columns) return refused
      lines.push(read.columns)
    }
    return { lines }
  }
  const read = readInput({ name: title, type, options }, value)
  return 'error' in read ? read : { lines: read.columns ? [read.columns] : [] }
}

/** The lines of a whole response, or everything wrong with it: a value refused, a required question left empty. */
export function readResponse(questions: FormQuestion[], answers: { questionId: string; value: unknown }[]): { lines: AnswerColumns[] } | { errors: string[] } {
  if (answers.some((a) => !questions.some((q) => q.id === a.questionId))) return { errors: ['Une réponse porte sur une question qui n’existe pas ou plus.'] }
  const errors: string[] = []
  const lines = questions.flatMap((q): AnswerColumns[] => {
    const answer = answers.find((a) => a.questionId === q.id)
    const read = answer ? readAnswer(q, answer.value) : { lines: [] }
    if ('error' in read) {
      errors.push(read.error)
      return []
    }
    if (q.required && !read.lines.length) errors.push(`${q.title} : réponse obligatoire.`)
    return read.lines.map((columns) => ({ questionId: q.id, ...columns }))
  })
  if (errors.length) return { errors }
  return lines.length ? { lines } : { errors: ['Répondez à au moins une question.'] }
}

/** The answers held by the lines of a response. No question: just deleted, its answers with it (common/snapshot.ts). */
export function toFormAnswers(rows: (AnswerRow & { question: { type: FormQuestionType } | null })[]): FormAnswer[] {
  const lines = rows.flatMap(({ question, ...line }) => (question ? [{ ...line, question }] : []))
  return [...new Set(lines.map((l) => l.questionId))].map((questionId) => {
    const own = lines.filter((l) => l.questionId === questionId)
    return { questionId, value: own[0].question.type === 'choices' ? own.flatMap((l) => l.optionId ?? []) : toCustomValue(own[0]) }
  })
}

/** An answer as text. Several choices are separated like the tags of a fiche. */
function answerText({ type, options }: FormQuestion, value: FormAnswer['value'] | undefined): string {
  if (Array.isArray(value)) return tagsText(options.filter((o) => value.includes(o.id)).map((o) => o.name))
  return valueText({ type: baseType(type), options }, value)
}

const instantText = (iso: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: APP_TIME_ZONE, dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso))

export interface NamedResponse {
  firstName: string
  lastName: string
  createdAt: string
  updatedAt: string
  answers: FormAnswer[]
}

/** One line per person, one column per question. */
export function responsesCsv(questions: FormQuestion[], responses: NamedResponse[]): string {
  const rows = responses.map((r) => [r.lastName, r.firstName, instantText(r.createdAt), instantText(r.updatedAt), ...questions.map((q) => answerText(q, r.answers.find((a) => a.questionId === q.id)?.value))])
  return toCsv([['Nom', 'Prénom', 'Répondu le', 'Modifié le', ...questions.map((q) => q.title)], ...rows])
}
