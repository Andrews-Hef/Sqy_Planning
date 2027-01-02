import type { AccessRole, ChoiceList, ListChoice, ServiceType, Team, TemplateItem } from '@rassemble/shared'
import { PERMISSIONS } from '../access-roles/rules'
import type { Prisma, PrismaClient } from '../generated/prisma/client'

/** Order of service of the Sabbath: Sabbath school at 9:30, then worship at 11:00. Also offered to types that exist already. */
export const SABBATH_TEMPLATE: TemplateItem[] = [
  { kind: 'header', title: 'École du sabbat', durationMin: 0 },
  { kind: 'item', title: 'Introduction', durationMin: 2, role: 'Animateur de l’école du sabbat' },
  { kind: 'song', title: 'Chant de louange 1', durationMin: 3, role: 'Chantres' },
  { kind: 'song', title: 'Chant de louange 2', durationMin: 3, role: 'Chantres' },
  { kind: 'item', title: 'Prière', durationMin: 2, role: 'Animateur de l’école du sabbat' },
  { kind: 'item', title: 'Bienvenue', durationMin: 4, posture: 'sitting', role: 'Animateur de l’école du sabbat' },
  { kind: 'song', title: 'Chant thème', durationMin: 3, posture: 'standing', role: 'Chantres' },
  { kind: 'item', title: 'Introduction à l’école du sabbat', durationMin: 3, posture: 'sitting', role: 'Animateur de l’école du sabbat' },
  { kind: 'header', title: 'Temps de partage', durationMin: 0 },
  { kind: 'item', title: 'Partage de la leçon, en groupes', durationMin: 45, posture: 'sitting' },
  { kind: 'item', title: 'Collecte des offrandes de l’école du sabbat', durationMin: 3, posture: 'sitting', role: 'Diacres' },
  { kind: 'item', title: 'Reconnaissance, santé, mission et encouragement', durationMin: 2, posture: 'sitting', role: 'Animateur de l’école du sabbat' },
  { kind: 'song', title: 'Chant d’assemblée', durationMin: 3, posture: 'standing', role: 'Chantres' },
  { kind: 'item', title: 'Prière finale de l’école du sabbat', durationMin: 2, posture: 'standing', role: 'Animateur de l’école du sabbat' },
  { kind: 'header', title: 'Temps d’annonces', durationMin: 0 },
  { kind: 'item', title: 'Annonces et préparation du culte', durationMin: 15 },
  { kind: 'header', title: 'Culte', durationMin: 0 },
  { kind: 'item', title: 'Morceau d’entrée des officiants', durationMin: 3, posture: 'sitting', role: 'Musiciens' },
  { kind: 'song', title: 'Chant de doxologie', durationMin: 3, posture: 'standing', role: 'Chantres' },
  { kind: 'item', title: 'Prière d’invocation', durationMin: 2, posture: 'standing', role: 'Prédicateur' },
  { kind: 'item', title: 'Bienvenue', durationMin: 5, posture: 'sitting', role: 'Officiant 1' },
  { kind: 'header', title: 'Temps de repentance', durationMin: 0 },
  { kind: 'song', title: 'Chant de repentance', durationMin: 3, posture: 'sitting', role: 'Chantres' },
  { kind: 'item', title: 'Lecture du texte de repentance', durationMin: 1, posture: 'sitting', role: 'Officiant 1' },
  { kind: 'item', title: 'Prière de repentance', durationMin: 3, posture: 'kneeling', role: 'Officiant 1' },
  { kind: 'header', title: 'Temps d’adoration, de louange et d’actions de grâce', durationMin: 0 },
  { kind: 'song', title: 'Chant d’adoration 1', durationMin: 5, posture: 'sittingStanding', role: 'Chantres' },
  { kind: 'song', title: 'Chant d’adoration 2', durationMin: 5, posture: 'sittingStanding', role: 'Chantres' },
  { kind: 'song', title: 'Chant d’adoration 3', durationMin: 4, posture: 'sittingStanding', role: 'Chantres' },
  { kind: 'item', title: 'Dîmes et offrandes : lecture et annonce', durationMin: 2, posture: 'sitting', role: 'Officiant 2' },
  { kind: 'song', title: 'Dîmes et offrandes : collecte et chant', durationMin: 5, posture: 'sitting', role: 'Chantres' },
  { kind: 'item', title: 'Prière d’actions de grâce', durationMin: 2, posture: 'standing', role: 'Officiant 2' },
  { kind: 'item', title: 'Histoire pour les enfants', durationMin: 8, posture: 'sitting', role: 'Histoire des enfants' },
  { kind: 'item', title: 'Temps de prière', durationMin: 10, posture: 'sitting', role: 'Temps de prière' },
  { kind: 'header', title: 'Temps de la Parole', durationMin: 0 },
  { kind: 'item', title: 'Lecture du texte de base', durationMin: 2, posture: 'standing', role: 'Officiant 2' },
  { kind: 'item', title: 'Message', durationMin: 25, posture: 'sitting', role: 'Prédicateur' },
  { kind: 'item', title: 'Prière d’édification et d’envoi', durationMin: 3, posture: 'standing', role: 'Prédicateur' },
  { kind: 'song', title: 'Chant spécial ou chant d’assemblée', durationMin: 5, posture: 'sitting', role: 'Chantres' },
  { kind: 'header', title: 'Temps d’envoi', durationMin: 0 },
  { kind: 'item', title: 'Bénédiction', durationMin: 2, posture: 'standing', role: 'Prédicateur' },
  { kind: 'song', title: 'Chant de bénédiction', durationMin: 3, posture: 'standing', role: 'Chantres' },
  { kind: 'item', title: 'Sortie des officiants', durationMin: 0, role: 'Musiciens' },
]

/** The dropdown lists of a fresh installation: the migration supplies them, the demo seed resets them. */
export const DEFAULT_CHOICES: Record<ChoiceList, ListChoice[]> = {
  statuses: [
    { id: 'membre', name: 'Membre', color: 'blue' },
    { id: 'participant', name: 'Participant régulier', color: 'violet' },
    { id: 'sympathisant', name: 'Sympathisant', color: 'teal' },
    { id: 'visiteur', name: 'Visiteur', color: 'amber' },
    { id: 'inactif', name: 'Inactif', color: 'slate' },
  ],
  eventCategories: [
    { id: 'culte', name: 'Culte', color: 'violet' },
    { id: 'jeunes', name: 'Jeunes', color: 'pink' },
    { id: 'priere', name: 'Prière', color: 'blue' },
    { id: 'formation', name: 'Formation', color: 'orange' },
    { id: 'communaute', name: 'Vie communautaire', color: 'teal' },
  ],
  groupCategories: [
    { id: 'maison', name: 'Groupe de maison', color: 'blue' },
    { id: 'jeunes', name: 'Jeunes', color: 'pink' },
    { id: 'etude', name: 'Étude biblique', color: 'violet' },
    { id: 'equipe', name: 'Équipe', color: 'teal' },
    { id: 'formation', name: 'Formation', color: 'orange' },
  ],
}

/** Reference data a fresh installation starts with (used by the seed and create-admin). */
export const DEFAULT_SERVICE_TYPES: ServiceType[] = [
  { id: 'st-celebration', name: 'Culte', defaultTime: '09:30', defaultWeekday: 6, category: 'culte', template: SABBATH_TEMPLATE },
  { id: 'st-priere', name: 'Soirée de prière', defaultTime: '19:30', defaultWeekday: 3, category: 'priere', template: [] },
  { id: 'st-special', name: 'Événements spéciaux', defaultTime: '18:00', category: 'culte', template: [] },
]

const ALL_TYPES = DEFAULT_SERVICE_TYPES.map((t) => t.id)

export const DEFAULT_TEAMS: Team[] = [
  { id: 'team-louange', name: 'Louange', tag: 'Louange', positions: ['Chant principal', 'Chœurs', 'Guitare', 'Basse', 'Batterie', 'Clavier'], serviceTypeIds: ALL_TYPES },
  { id: 'team-tech', name: 'Technique', tag: 'Technique', positions: ['Son', 'Projection', 'Diffusion en direct'], serviceTypeIds: ALL_TYPES },
  { id: 'team-accueil', name: 'Accueil', tag: 'Accueil', positions: ['Accueil entrée', 'Café', 'Nouveaux venus'], serviceTypeIds: ALL_TYPES },
  { id: 'team-enfants', name: 'Enfants', tag: 'Enfants', positions: ['Responsable', 'Moniteur 3-6 ans', 'Moniteur 7-11 ans'], serviceTypeIds: ['st-celebration', 'st-special'] },
]

export async function insertServiceTypes(db: PrismaClient, types: ServiceType[]) {
  await db.serviceType.createMany({
    data: types.map((t, sortOrder) => ({ id: t.id, name: t.name, defaultTime: t.defaultTime, defaultWeekday: t.defaultWeekday, category: t.category, template: t.template as unknown as Prisma.InputJsonValue, sortOrder })),
  })
}

/** Teams are linked to the given service types that exist in the database. */
export async function insertTeams(db: PrismaClient, teams: Team[]) {
  const existing = new Set((await db.serviceType.findMany({ select: { id: true } })).map((t) => t.id))
  for (const [sortOrder, t] of teams.entries()) {
    await db.team.create({
      data: {
        id: t.id,
        name: t.name,
        tag: t.tag,
        positions: t.positions,
        sortOrder,
        leaderId: t.leaderId ?? null,
        serviceTypes: { connect: t.serviceTypeIds.filter((id) => existing.has(id)).map((id) => ({ id })) },
      },
    })
  }
}

/** Starter roles: the migration supplies them to existing and new installations; the demo seed resets them. */
export const DEFAULT_ACCESS_ROLES: AccessRole[] = [
  { id: 'role-louange', name: 'Responsable louange', permissions: ['songs', 'teams', 'planning'] },
  { id: 'role-planning', name: 'Responsable planning', permissions: ['planning'] },
  { id: 'role-communication', name: 'Responsable communication', permissions: ['announcements'] },
  { id: 'role-accueil', name: 'Responsable accueil', permissions: ['attendance'] },
  { id: 'role-pastoral', name: 'Responsable pastoral', permissions: ['people', 'pathways'] },
  { id: 'role-delegue', name: 'Administrateur délégué', permissions: [...PERMISSIONS] },
]
