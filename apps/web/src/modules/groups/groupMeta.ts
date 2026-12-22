import type { GroupAccess, GroupCategory } from '@rassemble/shared'

export const GROUP_CATEGORIES: Record<GroupCategory, { label: string; className: string }> = {
  maison: { label: 'Groupe de maison', className: 'bg-violet-50 text-violet-700' },
  jeunes: { label: 'Jeunes', className: 'bg-pink-50 text-pink-700' },
  etude: { label: 'Étude biblique', className: 'bg-indigo-50 text-indigo-700' },
  equipe: { label: 'Équipe', className: 'bg-emerald-50 text-emerald-700' },
  formation: { label: 'Formation', className: 'bg-amber-50 text-amber-700' },
}

export const GROUP_ACCESS: Record<GroupAccess, { label: string; hint: string }> = {
  open: { label: 'Entrée libre', hint: 'Chacun peut rejoindre le groupe depuis le portail.' },
  request: { label: 'Sur demande', hint: 'Le responsable ou un administrateur accepte chaque demande.' },
  confidential: { label: 'Confidentiel', hint: 'Seuls ses membres et les administrateurs savent qu’il existe. Le responsable ou un administrateur ajoute les membres ; les demandes en attente sont effacées.' },
}
