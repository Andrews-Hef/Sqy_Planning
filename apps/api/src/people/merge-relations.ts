/**
 * Fusion de deux fiches : ce que devient chaque relation de Person.
 * Each planner reads, says what will happen, and returns the write to run. The preview only
 * reads the plans; the merge runs them. So what is announced is what is done.
 */
import { ConflictException } from '@nestjs/common'
import type { MergeSource } from '@rassemble/shared'
import { APP_TIME_ZONE } from '../calendar/rules'
import { PREFERENCE_INCLUDE } from '../common/mappers'
import type { CheckIn, Prisma } from '../generated/prisma/client'
import { toCustomValue } from './custom-fields'
import { VALUE_INCLUDE } from './custom-values'
import { removeIfEmpty } from './households.controller'
import { combineAnswers, combinePreferences, combineSignUps, earliest, earliestArrival, latest, latestOrPresent, pairRows, pendingOrLatest, settleValues, type MergeIds, type Pair } from './merge'

type Tx = Prisma.TransactionClient

/** A code already given to a parent keeps working. */
const childFields = ({ kept, absorbed }: Pair<CheckIn>) =>
  !kept.childCode && absorbed.childCode ? { childCode: absorbed.childCode, childLeftAt: absorbed.childLeftAt, childPickedUpBy: absorbed.childPickedUpBy } : {}

export interface MergeContext extends MergeIds {
  tx: Tx
  /** Account of the admin who merges. */
  actorId: string
  /** Otherwise the gifts move without a word about them. */
  seesDonations: boolean
  /** Same for the pastoral notes. */
  seesPastoral: boolean
  /** Confirms people on an event's waiting list when seats are freed. */
  promote: (tx: Tx, eventId: string) => Promise<void>
  /** Custom field → the fiche whose value stays. Empty for a preview. */
  customChoices: ReadonlyMap<string, MergeSource>
}

export interface RelationPlan {
  label: string
  moved: number
  merged?: number
  detail?: string
  warnings?: string[]
  blockers?: string[]
  apply: () => Promise<unknown>
}

type Planner = (ctx: MergeContext) => Promise<RelationPlan>

/** Every relation of Person but its status, a column of the fiche itself: a new one does not compile, and fails a test, until it is handled here. */
export type PersonRelation = Exclude<keyof Prisma.PersonInclude, '_count' | 'statusChoice'>

const formatDay = (d: Date) => new Intl.DateTimeFormat('fr-FR', { timeZone: APP_TIME_ZONE, day: 'numeric', month: 'long', year: 'numeric' }).format(d)
const formatEuros = (n: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(n)

const both = ({ kept, absorbed }: MergeIds) => ({ personId: { in: [kept, absorbed] } })
const keysOf = <T>(pairs: Pair<T>[]) => pairs.map((p) => p.key)

const ACCOUNT_LABEL = 'Compte d’accès'

/** For a relation without any uniqueness rule, `apply` is one updateMany. Otherwise: combine the pairs, drop the absorbed copies, move the rest. */
export const RELATIONS: Record<PersonRelation, Planner> = {
  donations: async ({ tx, kept, absorbed, seesDonations }) => {
    const { _count, _sum } = await tx.donation.aggregate({ where: { personId: absorbed }, _count: true, _sum: { amount: true } })
    return {
      label: 'Dons',
      moved: seesDonations ? _count : 0,
      ...(seesDonations && { detail: formatEuros(Number(_sum.amount ?? 0)) }),
      apply: () => tx.donation.updateMany({ where: { personId: absorbed }, data: { personId: kept } }),
    }
  },

  /** One assignment per person and plan. Same team and position: one stays. Different ones: refused, or one would be lost. */
  assignments: async (ctx) => {
    const { tx, kept, absorbed } = ctx
    const rows = await tx.assignment.findMany({
      where: both(ctx),
      select: { id: true, personId: true, planId: true, teamId: true, position: true, status: true, plan: { select: { title: true, date: true } }, team: { select: { name: true } } },
    })
    const { pairs, alone } = pairRows(rows, ctx, (r) => r.planId)
    const isSamePost = ({ kept: k, absorbed: a }: (typeof pairs)[number]) => k.teamId === a.teamId && k.position === a.position
    const planName = ({ kept: k }: (typeof pairs)[number]) => `« ${k.plan.title} » du ${formatDay(k.plan.date)}`
    return {
      label: 'Affectations',
      moved: alone.length,
      merged: pairs.length,
      blockers: pairs
        .filter((p) => !isSamePost(p))
        .map(
          (p) =>
            `${planName(p)} : les deux fiches servent à des postes différents (${p.kept.team.name}, ${p.kept.position} ; ${p.absorbed.team.name}, ${p.absorbed.position}). Une personne n’a qu’une affectation par culte : retirez l’une des deux dans le plan avant de fusionner.`,
        ),
      warnings: pairs
        .filter((p) => isSamePost(p) && p.kept.status !== p.absorbed.status)
        .map((p) => `${planName(p)} : les deux réponses diffèrent. Une réponse confirmée l’emporte, puis un refus sur une absence de réponse.`),
      apply: async () => {
        for (const p of pairs) await tx.assignment.update({ where: { id: p.kept.id }, data: { status: combineAnswers(p.kept.status, p.absorbed.status) } })
        await tx.assignment.deleteMany({ where: { personId: absorbed, planId: { in: keysOf(pairs) } } })
        await tx.assignment.updateMany({ where: { personId: absorbed }, data: { personId: kept } })
      },
    }
  },

  planItems: async ({ tx, kept, absorbed }) => ({
    label: 'Éléments de déroulé',
    moved: await tx.planItem.count({ where: { personId: absorbed } }),
    apply: () => tx.planItem.updateMany({ where: { personId: absorbed }, data: { personId: kept } }),
  }),

  teamsLed: async ({ tx, kept, absorbed }) => ({
    label: 'Équipes dirigées',
    moved: await tx.team.count({ where: { leaderId: absorbed } }),
    apply: () => tx.team.updateMany({ where: { leaderId: absorbed }, data: { leaderId: kept } }),
  }),

  /** Same group: the older membership date stays. */
  memberships: async (ctx) => {
    const { tx, kept, absorbed } = ctx
    const rows = await tx.groupMember.findMany({ where: both(ctx) })
    const { pairs, alone } = pairRows(rows, ctx, (r) => r.groupId)
    return {
      label: 'Groupes',
      moved: alone.length,
      merged: pairs.length,
      apply: async () => {
        for (const p of pairs)
          await tx.groupMember.update({
            where: { groupId_personId: { groupId: p.key, personId: kept } },
            data: { joinedAt: earliest(p.kept.joinedAt, p.absorbed.joinedAt) },
          })
        await tx.groupMember.deleteMany({ where: { personId: absorbed, groupId: { in: keysOf(pairs) } } })
        await tx.groupMember.updateMany({ where: { personId: absorbed }, data: { personId: kept } })
      },
    }
  },

  groupsLed: async ({ tx, kept, absorbed }) => ({
    label: 'Groupes dirigés',
    moved: await tx.group.count({ where: { leaderId: absorbed } }),
    apply: () => tx.group.updateMany({ where: { leaderId: absorbed }, data: { leaderId: kept } }),
  }),

  messages: async ({ tx, kept, absorbed }) => ({
    label: 'Messages de groupe',
    moved: await tx.groupMessage.count({ where: { personId: absorbed } }),
    apply: () => tx.groupMessage.updateMany({ where: { personId: absorbed }, data: { personId: kept } }),
  }),

  /** Same event: see combineSignUps. Seats freed go to the waiting list, as after a cancellation. */
  registrations: async (ctx) => {
    const { tx, kept, absorbed, promote } = ctx
    const rows = await tx.registration.findMany({ where: both(ctx), include: { event: { select: { title: true } } } })
    const { pairs, alone } = pairRows(rows, ctx, (r) => r.eventId)
    const merged = pairs.map((p) => ({ ...p, result: combineSignUps(p.kept, p.absorbed) }))
    return {
      label: 'Inscriptions',
      moved: alone.length,
      merged: pairs.length,
      warnings: merged.map(
        ({ kept: k, absorbed: a, result }) =>
          `« ${k.event.title} » : inscrit(e) sur les deux fiches (places demandées : ${k.seats} et ${a.seats}). Une seule inscription est gardée, ${result.status === 'confirmed' ? 'confirmée' : 'en liste d’attente'}, places : ${result.seats}.`,
      ),
      apply: async () => {
        for (const p of merged) await tx.registration.update({ where: { id: p.kept.id }, data: p.result })
        await tx.registration.deleteMany({ where: { personId: absorbed, eventId: { in: keysOf(pairs) } } })
        await tx.registration.updateMany({ where: { personId: absorbed }, data: { personId: kept } })
        for (const p of merged) await promote(tx, p.key)
      },
    }
  },

  /** Same event or plan: one check-in, with the first arrival. Without an event id nothing proves it is the same: both stay. */
  checkIns: async (ctx) => {
    const { tx, kept, absorbed } = ctx
    const rows = await tx.checkIn.findMany({ where: both(ctx) })
    const { pairs, alone } = pairRows(rows, ctx, (r) => r.eventId)
    return {
      label: 'Présences',
      moved: alone.length,
      merged: pairs.length,
      apply: async () => {
        for (const p of pairs) await tx.checkIn.update({ where: { id: p.kept.id }, data: { checkedInAt: earliestArrival(p.kept.checkedInAt, p.absorbed.checkedInAt), ...childFields(p) } })
        await tx.checkIn.deleteMany({ where: { personId: absorbed, eventId: { in: keysOf(pairs) } } })
        await tx.checkIn.updateMany({ where: { personId: absorbed }, data: { personId: kept } })
      },
    }
  },

  unavailabilities: async ({ tx, kept, absorbed }) => ({
    label: 'Indisponibilités',
    moved: await tx.unavailability.count({ where: { personId: absorbed } }),
    apply: () => tx.unavailability.updateMany({ where: { personId: absorbed }, data: { personId: kept } }),
  }),

  /** One per person: see combinePreferences. */
  servicePreference: async (ctx) => {
    const { tx, kept, absorbed } = ctx
    const rows = await tx.servicePreference.findMany({ where: both(ctx), include: PREFERENCE_INCLUDE })
    const mine = rows.find((r) => r.personId === kept)
    const theirs = rows.find((r) => r.personId === absorbed)
    const label = 'Préférences de service'
    if (!theirs) return { label, moved: 0, apply: async () => {} }
    if (!mine) return { label, moved: 1, apply: () => tx.servicePreference.update({ where: { personId: absorbed }, data: { personId: kept } }) }
    return {
      label,
      moved: 0,
      merged: 1,
      warnings: ['Les deux fiches ont des préférences de service : la limite par mois la plus basse, tous les types et moments préférés et le souhait de servir en famille sont gardés.'],
      apply: async () => {
        const { serviceTypes, ...rest } = combinePreferences(mine, theirs)
        await tx.servicePreference.update({ where: { personId: kept }, data: { ...rest, serviceTypes: { set: serviceTypes } } })
        await tx.servicePreference.delete({ where: { personId: absorbed } })
      },
    }
  },

  announcements: async ({ tx, kept, absorbed }) => ({
    label: 'Annonces',
    moved: await tx.announcement.count({ where: { authorId: absorbed } }),
    apply: () => tx.announcement.updateMany({ where: { authorId: absorbed }, data: { authorId: kept } }),
  }),

  eventRequests: async ({ tx, kept, absorbed }) => ({
    label: 'Événements proposés',
    moved: await tx.eventRequest.count({ where: { authorId: absorbed } }),
    apply: () => tx.eventRequest.updateMany({ where: { authorId: absorbed }, data: { authorId: kept } }),
  }),

  tasks: async ({ tx, kept, absorbed }) => ({
    label: 'Tâches',
    moved: await tx.task.count({ where: { personId: absorbed } }),
    apply: () => tx.task.updateMany({ where: { personId: absorbed }, data: { personId: kept } }),
  }),

  pastoralNotes: async ({ tx, kept, absorbed, seesPastoral }) => ({
    label: 'Notes de suivi pastoral',
    moved: seesPastoral ? await tx.pastoralNote.count({ where: { personId: absorbed } }) : 0,
    apply: () => tx.pastoralNote.updateMany({ where: { personId: absorbed }, data: { personId: kept } }),
  }),

  /**
   * Every follow-up is kept. Both fiches in the same pathway: a person follows it once at a time, so the one
   * at the furthest step goes on (same step: the kept fiche's) and the other one is stopped, with its dates.
   */
  pathwayFollowUps: async (ctx) => {
    const { tx, kept, absorbed } = ctx
    const rows = await tx.pathwayFollowUp.findMany({ where: both(ctx), include: { pathway: { select: { name: true } }, step: { select: { position: true } } } })
    const { pairs } = pairRows(rows.filter((r) => r.active), ctx, (r) => r.pathwayId)
    const place = (r: (typeof rows)[number]) => r.step?.position ?? -1
    const stopped = pairs.map((p) => (place(p.absorbed) > place(p.kept) ? p.kept : p.absorbed))
    return {
      label: 'Parcours suivis',
      moved: rows.filter((r) => r.personId === absorbed).length,
      warnings: stopped.map((r) => `« ${r.pathway.name} » : les deux fiches suivent ce parcours. Le suivi le plus avancé continue, avec son responsable ; l’autre est arrêté et reste dans l’historique.`),
      apply: async () => {
        const endedAt = new Date()
        for (const { id } of stopped) await tx.pathwayFollowUp.update({ where: { id }, data: { active: null, outcome: 'stopped', endedAt, events: { create: { kind: 'stopped', at: endedAt } } } })
        await tx.pathwayFollowUp.updateMany({ where: { personId: absorbed }, data: { personId: kept } })
      },
    }
  },

  /** Filled in on one fiche: kept. On both with different values: the admin chooses, or the merge is refused. */
  customValues: async (ctx) => {
    const { tx, kept, absorbed, customChoices } = ctx
    const rows = await tx.customValue.findMany({ where: both(ctx), include: VALUE_INCLUDE })
    const { pairs, alone } = pairRows(rows, ctx, (r) => r.fieldId)
    const settled = settleValues(pairs, toCustomValue, customChoices)
    return {
      label: 'Champs personnalisés',
      moved: alone.length,
      merged: pairs.length,
      apply: async () => {
        if (settled.undecided.length) throw new ConflictException('Un champ personnalisé a deux valeurs différentes, et aucune n’est choisie. Rouvrez la fusion pour indiquer laquelle garder.')
        await tx.customValue.deleteMany({ where: { personId: kept, fieldId: { in: settled.absorbed } } })
        await tx.customValue.deleteMany({ where: { personId: absorbed, fieldId: { in: keysOf(pairs).filter((key) => !settled.absorbed.includes(key)) } } })
        await tx.customValue.updateMany({ where: { personId: absorbed }, data: { personId: kept } })
      },
    }
  },

  /** Same form: the latest response stays, whole. Two responses are never mixed. */
  formResponses: async (ctx) => {
    const { tx, kept, absorbed } = ctx
    const rows = await tx.formResponse.findMany({ where: both(ctx), include: { form: { select: { title: true } } } })
    const { pairs, alone } = pairRows(rows, ctx, (r) => r.formId)
    return {
      label: 'Réponses aux formulaires',
      moved: alone.length,
      merged: pairs.length,
      warnings: pairs.map((p) => `« ${p.kept.form.title} » : les deux fiches ont répondu. Seule la réponse la plus récente, du ${formatDay(latest(p.kept, p.absorbed).updatedAt)}, est gardée.`),
      apply: async () => {
        const dropped = pairs.map((p) => (latest(p.kept, p.absorbed) === p.kept ? p.absorbed.id : p.kept.id))
        await tx.formResponse.deleteMany({ where: { id: { in: dropped } } })
        await tx.formResponse.updateMany({ where: { personId: absorbed }, data: { personId: kept } })
      },
    }
  },

  /** Same meeting: "present" wins, otherwise the latest answer. */
  meetingResponses: async (ctx) => {
    const { tx, kept, absorbed } = ctx
    const rows = await tx.groupMeetingResponse.findMany({ where: both(ctx) })
    const { pairs, alone } = pairRows(rows, ctx, (r) => r.meetingId)
    return {
      label: 'Réponses aux rencontres',
      moved: alone.length,
      merged: pairs.length,
      apply: async () => {
        for (const p of pairs) {
          const { answer, updatedAt } = latestOrPresent(p.kept, p.absorbed)
          await tx.groupMeetingResponse.update({ where: { meetingId_personId: { meetingId: p.key, personId: kept } }, data: { answer, updatedAt } })
        }
        await tx.groupMeetingResponse.deleteMany({ where: { personId: absorbed, meetingId: { in: keysOf(pairs) } } })
        await tx.groupMeetingResponse.updateMany({ where: { personId: absorbed }, data: { personId: kept } })
      },
    }
  },

  /** One request per person and group, and none once the merged person is a member of it. */
  joinRequests: async (ctx) => {
    const { tx, kept, absorbed } = ctx
    const rows = await tx.groupJoinRequest.findMany({ where: both(ctx) })
    const memberships = await tx.groupMember.findMany({ where: both(ctx) })
    const joined = new Set(memberships.map((m) => m.groupId))
    const settled = rows.filter((r) => joined.has(r.groupId))
    const { pairs, alone } = pairRows(rows.filter((r) => !joined.has(r.groupId)), ctx, (r) => r.groupId)
    return {
      label: 'Demandes pour rejoindre un groupe',
      moved: alone.length,
      merged: pairs.length,
      warnings: settled.length ? ['Une demande pour rejoindre un groupe est effacée : la personne en fait déjà partie.'] : [],
      apply: async () => {
        await tx.groupJoinRequest.deleteMany({ where: { id: { in: settled.map((r) => r.id) } } })
        for (const p of pairs) {
          const { message, status, createdAt, reviewedAt } = pendingOrLatest(p.kept, p.absorbed)
          await tx.groupJoinRequest.update({ where: { id: p.kept.id }, data: { message, status, createdAt, reviewedAt } })
        }
        await tx.groupJoinRequest.deleteMany({ where: { personId: absorbed, groupId: { in: keysOf(pairs) } } })
        await tx.groupJoinRequest.updateMany({ where: { personId: absorbed }, data: { personId: kept } })
      },
    }
  },

  /** One household per person: the kept fiche stays in its own. */
  household: async (ctx) => {
    const { tx, kept, absorbed } = ctx
    const rows = await tx.householdMember.findMany({ where: both(ctx), include: { household: { select: { name: true } } } })
    const mine = rows.find((r) => r.personId === kept)
    const theirs = rows.find((r) => r.personId === absorbed)
    const label = 'Foyer'
    if (!theirs) return { label, moved: 0, apply: async () => {} }
    if (!mine) return { label, moved: 1, apply: () => tx.householdMember.update({ where: { personId: absorbed }, data: { personId: kept } }) }
    return {
      label,
      moved: 0,
      merged: 1,
      warnings:
        mine.householdId === theirs.householdId
          ? []
          : [`Les deux fiches ont un foyer différent : « ${mine.household.name} » est gardé, la personne quitte « ${theirs.household.name} » (supprimé s’il devient vide).`],
      apply: async () => {
        await tx.householdMember.delete({ where: { personId: absorbed } })
        await removeIfEmpty(tx, theirs.householdId)
      },
    }
  },

  /** The account follows, with its calendar address; its sessions are cut. Never two accounts for one fiche. */
  user: async (ctx) => {
    const { tx, kept, absorbed, actorId } = ctx
    const users = await tx.user.findMany({ where: both(ctx), select: { id: true, personId: true } })
    const theirs = users.find((u) => u.personId === absorbed)
    if (!theirs) return { label: ACCOUNT_LABEL, moved: 0, apply: async () => {} }
    if (users.length > 1)
      return {
        label: ACCOUNT_LABEL,
        moved: 0,
        blockers: ['Les deux fiches ont un compte d’accès. Retirez l’accès de l’une des deux avant de fusionner.'],
        apply: async () => {},
      }
    return {
      label: ACCOUNT_LABEL,
      moved: 1,
      warnings: [
        theirs.id === actorId
          ? 'Le compte rattaché à la fiche gardée est le vôtre : vous devrez vous reconnecter après la fusion.'
          : 'Le compte d’accès est rattaché à la fiche gardée, sans changement d’adresse ni de mot de passe. La personne devra se reconnecter.',
      ],
      apply: () => tx.user.update({ where: { id: theirs.id }, data: { personId: kept, tokenVersion: { increment: 1 } } }),
    }
  },
}

/** In order, one at a time: a transaction has a single connection. */
export async function planRelations(ctx: MergeContext) {
  const plans: (RelationPlan & { key: string })[] = []
  for (const [key, plan] of Object.entries(RELATIONS)) plans.push({ key, ...(await plan(ctx)) })
  return plans
}
