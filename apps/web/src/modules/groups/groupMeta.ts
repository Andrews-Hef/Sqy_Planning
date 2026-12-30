import type { GroupAccess, GroupCategory } from '@rassemble/shared'

/** Same colours as the events for « Jeunes » and « Formation ». */
export const GROUP_CATEGORIES: Record<GroupCategory, { label: string; className: string }> = {
  maison: { label: 'Groupe de maison', className: 'bg-blue-100 text-blue-800' },
  jeunes: { label: 'Jeunes', className: 'bg-pink-100 text-pink-800' },
  etude: { label: 'Étude biblique', className: 'bg-violet-100 text-violet-800' },
  equipe: { label: 'Équipe', className: 'bg-teal-100 text-teal-800' },
  formation: { label: 'Formation', className: 'bg-orange-100 text-orange-800' },
}

export const GROUP_ACCESS: Record<GroupAccess, { label: string; hint: string }> = {
  open: { label: 'Entrée libre', hint: 'Chacun peut rejoindre le groupe depuis le portail.' },
  request: { label: 'Sur demande', hint: 'Le responsable ou un administrateur accepte chaque demande.' },
  confidential: { label: 'Confidentiel', hint: 'Seuls ses membres et les administrateurs savent qu’il existe. Le responsable ou un administrateur ajoute les membres ; les demandes en attente sont effacées.' },
}
