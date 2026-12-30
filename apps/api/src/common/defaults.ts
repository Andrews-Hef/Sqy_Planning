import type { AccessRole, ServiceType, Team, TemplateItem } from '@rassemble/shared'
import { PERMISSIONS } from '../access-roles/rules'
import type { Prisma, PrismaClient } from '../generated/prisma/client'

/** Default order of service of the weekly service. */
const WEEKLY_TEMPLATE: TemplateItem[] = [
  { kind: 'header', title: 'Accueil', durationMin: 0 },
  { kind: 'media', title: 'Compte à rebours', durationMin: 5 },
  { kind: 'item', title: 'Mot de bienvenue', durationMin: 3 },
  { kind: 'header', title: 'Louange', durationMin: 0 },
  { kind: 'song', title: 'Chant d’ouverture', durationMin: 5 },
  { kind: 'song', title: 'Chant 2', durationMin: 5 },
  { kind: 'item', title: 'Prière', durationMin: 3 },
  { kind: 'header', title: 'Message', durationMin: 0 },
  { kind: 'item', title: 'Lecture biblique', durationMin: 4 },
  { kind: 'item', title: 'Prédication', durationMin: 30 },
  { kind: 'header', title: 'Envoi', durationMin: 0 },
  { kind: 'song', title: 'Chant de réponse', durationMin: 5 },
  { kind: 'item', title: 'Annonces & bénédiction', durationMin: 5 },
]

/** Reference data a fresh installation starts with (used by the seed and create-admin). */
export const DEFAULT_SERVICE_TYPES: ServiceType[] = [
  { id: 'st-celebration', name: 'Célébration', defaultTime: '10:30', defaultWeekday: 6, category: 'culte', template: WEEKLY_TEMPLATE },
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
