import type { CustomFieldType, FormQuestionType, PersonCustomValue, PersonList } from '@rassemble/shared'
import type { CustomFieldInput } from '../../lib/api'
import { plural } from '../../lib/format'

/** Same limits as the API. */
export const FIELDS_MAX = 20
export const NAME_MAX = 60
export const OPTIONS_MAX = 30

export const CUSTOM_TYPE_LABEL: Record<CustomFieldType, string> = {
  text: 'Texte court',
  date: 'Date',
  boolean: 'Oui / non',
  choice: 'Choix dans une liste',
  choices: 'Plusieurs choix dans une liste',
}

export const hasChoices = (type: FormQuestionType) => type === 'choice' || type === 'choices'

/** A choice being edited: `key` identifies its line, `id` is absent until it is saved. */
export interface OptionDraft {
  key: string
  id?: string
  name: string
}

/** What to send: names trimmed, blank lines dropped. */
export const toInput = (name: string, type: CustomFieldType, options: OptionDraft[]): CustomFieldInput => ({
  name: name.trim(),
  options: hasChoices(type) ? options.flatMap((o) => (o.name.trim() ? [{ ...(o.id && { id: o.id }), name: o.name.trim() }] : [])) : [],
})

/** Why the form cannot be sent, or an empty text. A choice emptied is not removed in silence: it has its own button. */
export function formError(name: string, type: CustomFieldType, options: OptionDraft[]): string {
  if (!name.trim()) return 'Le nom du champ est obligatoire.'
  if (!hasChoices(type)) return ''
  if (options.some((o) => o.id && !o.name.trim())) return 'Un choix ne peut pas être vide : écrivez son nom ou retirez-le.'
  return options.some((o) => o.name.trim()) ? '' : 'Ajoutez au moins un choix.'
}

/** Asked before a field is deleted: how many fiches lose a value, and which lists stop working. */
export function removalQuestion(field: { id: string; name: string }, values: PersonCustomValue[], lists: PersonList[]): string {
  const uses = values.filter((v) => v.fieldId === field.id).length
  const loss = uses ? `Sa valeur sera effacée sur ${plural(uses, 'fiche')}.` : 'Aucune fiche ne l’utilise.'
  const broken = lists.filter((l) => l.criteria.custom?.some((c) => c.fieldId === field.id)).map((l) => `« ${l.name} »`)
  const notice = broken.length ? ` ${broken.length > 1 ? 'Les listes' : 'La liste'} ${broken.join(', ')} ne s’${broken.length > 1 ? 'afficheront' : 'affichera'} plus tant que le critère sur ce champ n’est pas retiré.` : ''
  return `Supprimer le champ « ${field.name} » ? ${loss}${notice} Cette action est irréversible.`
}
