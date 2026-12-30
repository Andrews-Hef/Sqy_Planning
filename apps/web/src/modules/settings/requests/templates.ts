import type { RequestCircuit, RequestSettings, RequestStep } from '@rassemble/shared'

const callback = 'Quand et comment vous recontacter ? N’indiquez aucun détail confidentiel.'
const announcement = 'Quel texte diffuser, sur quels supports et pendant quelle période ?'
const room = 'Quels horaires, quelle capacité et quel matériel prévoir ?'
const technical = 'Quels équipements prévoir et à quelle heure commencer les essais ?'
const music = 'Quelle intervention souhaitez-vous, à quel moment et pour quelle durée ?'

// Suggestions only. A new configuration never inherits previous recipients or department identifiers.
const examples = [
  ['Anciennat', 'Demander un accompagnement', callback],
  ['Secrétariat', 'Contacter le secrétariat', 'Quelle démarche souhaitez-vous effectuer ?'],
  ['Trésorerie', 'Contacter la trésorerie', 'Quelle est votre question ? Ne transmettez aucune coordonnée bancaire.'],
  ['Communication', 'Faire une annonce', announcement],
  ['EDS Adultes'], ['Évangélisation'],
  ['Musique et Liturgie', 'Intervenir pendant un culte', music],
  ['Technique et son/vidéo', 'Préparer le son ou la vidéo', technical],
  ['Diaconat', 'Réserver une salle ou du matériel', room],
  ['EDS Enfants'], ['MBS'], ['JA'], ['MAE'], ['MIFEM'],
  ['Santé', 'Contacter le département Santé', callback],
  ['Secours Adventiste', 'Contacter le Secours Adventiste', callback],
  ['Ministère des Hommes'], ['Ministère des Séniors'], ['Éducation Chrétienne'],
  ['Prière', 'Être recontacté pour la prière', callback], ['Famille'],
  ['Comité', 'Soumettre un projet au comité', 'Quelle décision attendez-vous et pour quelle échéance ?'],
  ['Pasteur', 'Demander un entretien pastoral', callback],
] as const

export function requestTemplates(): Pick<RequestSettings, 'departments' | 'circuits'> {
  const departments = examples.map(([name]) => ({ id: crypto.randomUUID(), name, recipientIds: [] }))
  const ids = new Map(departments.map((d) => [d.name, d.id]))
  const step = (name: typeof examples[number][0], question: string, optional = false, requires: string[] = []): RequestStep =>
    ({ departmentId: ids.get(name)!, questions: [question], optional, requires })

  const circuits: RequestCircuit[] = examples.map(([name, title, question]) => ({
    id: crypto.randomUUID(), name: title ?? `Contacter le département — ${name}`,
    description: question === callback ? 'Indiquez uniquement vos disponibilités et votre moyen de contact.' : '',
    enabled: false, steps: [step(name, question ?? 'De quoi avez-vous besoin ? Évitez les informations confidentielles.')],
  }))
  const venue = step('Diaconat', room)
  circuits.push({
    id: crypto.randomUUID(), name: 'Organiser une rencontre', enabled: false,
    description: 'Demandez une salle et choisissez les autres équipes à solliciter. La communication attendra l’accord du diaconat avant de valider.',
    steps: [
      venue, step('Technique et son/vidéo', technical, true), step('Musique et Liturgie', music, true),
      step('Communication', announcement, true, [venue.departmentId]),
    ],
  })
  return { departments, circuits }
}
