/** Listes déroulantes modifiables dans les Réglages : statuts des fiches, catégories d'événements, types de groupes. Règles pures. */
import type { ChoiceColor, ChoiceList, ListChoice } from '@rassemble/shared'
import { fold } from '../people/import'

export const CHOICE_LISTS = ['statuses', 'eventCategories', 'groupCategories'] as const satisfies ChoiceList[]
export const COLORS = ['slate', 'blue', 'violet', 'pink', 'orange', 'amber', 'teal'] as const satisfies ChoiceColor[]
export const CHOICES_MAX = 20
export const NAME_MAX = 40
/** Id of a choice sent with a fiche, an event or a group. That it exists is for the database: a foreign key. */
export const CHOICE_ID = /^[\w-]{1,64}$/

/**
 * Choices a rule of the code names by their id: renamed at will, never removed. The sentence is shown in the settings.
 * A new rule on a choice adds it here.
 */
const KEPT: Record<ChoiceList, Record<string, string>> = {
  statuses: {
    membre: 'L’application s’en sert pour savoir quand quelqu’un devient membre.',
    visiteur: 'Une nouvelle fiche le reçoit si rien d’autre n’est choisi, et l’accueil compte ces personnes.',
    inactif: 'Les personnes qui l’ont ne sont plus proposées dans les équipes ni comptées comme actives.',
  },
  eventCategories: {
    culte: 'Les cultes du planning la portent, et l’agenda s’en sert pour les heures du sabbat.',
    priere: 'Les annonces liées à ces événements deviennent des sujets de prière.',
    communaute: 'Un nouvel événement la reçoit si rien d’autre n’est choisi.',
  },
  groupCategories: {
    maison: 'Un nouveau groupe le reçoit si rien d’autre n’est choisi.',
    equipe: 'Les groupes de ce type ne sont pas proposés aux membres dans le portail.',
  },
}

export const keptReason = (list: ChoiceList, id: string): string | undefined => (Object.hasOwn(KEPT[list], id) ? KEPT[list][id] : undefined)

/** As an import compares them: two choices it could not tell apart are the same. */
const sameName = (a: string, b: string) => (fold(a) || a) === (fold(b) || b)

/** Why a choice cannot take this name, or null. */
export const nameRefusal = (name: string, others: Pick<ListChoice, 'name'>[]): string | null => {
  const taken = others.find((o) => sameName(o.name, name))
  return taken ? `Cette liste contient déjà « ${taken.name} ».` : null
}

/** Why a choice cannot give way to `replacement`, or null. `detail`: what uses it, empty when nothing does. */
export function replacementRefusal(choice: ListChoice, choices: ListChoice[], replacement: string | undefined, detail: string): string | null {
  if (replacement === undefined) return detail ? `« ${choice.name} » est encore utilisé : ${detail}. Choisissez par quoi le remplacer.` : null
  if (replacement === choice.id) return 'Choisissez un autre choix que celui que vous retirez.'
  return choices.some((c) => c.id === replacement) ? null : 'Le choix de remplacement n’existe plus. Rechargez la page, puis recommencez.'
}

/** "3 fiches et 1 liste enregistrée": `counts` with their singular and plural names, the empty ones left out. */
export function usesText(counts: { count: number; words: readonly [one: string, many: string] }[]): string {
  const parts = counts.filter((c) => c.count).map(({ count, words: [one, many] }) => `${count} ${count > 1 ? many : one}`)
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} et ${parts.at(-1)}` : (parts[0] ?? '')
}
