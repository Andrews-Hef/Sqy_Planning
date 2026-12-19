import type { ServiceType, Team } from '@rassemble/shared'

/** Reference data a fresh installation starts with (used by the seed and create-admin). */
export const DEFAULT_TEAMS: Team[] = [
  { id: 'team-louange', name: 'Louange', tag: 'Louange', positions: ['Chant principal', 'Chœurs', 'Guitare', 'Basse', 'Batterie', 'Clavier'] },
  { id: 'team-tech', name: 'Technique', tag: 'Technique', positions: ['Son', 'Projection', 'Diffusion en direct'] },
  { id: 'team-accueil', name: 'Accueil', tag: 'Accueil', positions: ['Accueil entrée', 'Café', 'Nouveaux venus'] },
  { id: 'team-enfants', name: 'Enfants', tag: 'Enfants', positions: ['Responsable', 'Moniteur 3-6 ans', 'Moniteur 7-11 ans'] },
]

export const DEFAULT_SERVICE_TYPES: ServiceType[] = [
  { id: 'st-dimanche', name: 'Célébration du dimanche', defaultTime: '10:30' },
  { id: 'st-priere', name: 'Soirée de prière', defaultTime: '19:30' },
  { id: 'st-special', name: 'Événements spéciaux', defaultTime: '18:00' },
]
