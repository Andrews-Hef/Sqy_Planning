import type { GroupAccess } from '@rassemble/shared'

export const GROUP_ACCESS: Record<GroupAccess, { label: string; hint: string }> = {
  open: { label: 'Entrée libre', hint: 'Chacun peut rejoindre le groupe depuis le portail.' },
  request: { label: 'Sur demande', hint: 'Le responsable ou un administrateur accepte chaque demande.' },
  confidential: { label: 'Confidentiel', hint: 'Seuls ses membres et les administrateurs savent qu’il existe. Le responsable ou un administrateur ajoute les membres ; les demandes en attente sont effacées.' },
}
