/**
 * Tout ce que l'application conserve sur une personne, en JSON lisible (clés en français).
 * Règles pures : la lecture en base est dans personal-data.controller.ts.
 */
import type { JournalType, RequestMessage } from '@rassemble/shared'
import type { Prisma } from '../generated/prisma/client'
import { TYPE_LABEL } from '../journal/routes'

const day = (d: Date | null) => d && d.toISOString().slice(0, 10)
const instant = (d: Date | null) => d && d.toISOString()

/** Enough to name a group, or to hide it (see groupName below). */
const GROUP = { id: true, name: true, access: true } as const

/**
 * Columns read for the file, listed one by one: secrets (password hash, invitation token hash,
 * token version) are never read, and other people's data is limited to the name of a group,
 * team, plan or event. A new relation of Person must be added here AND in personalData();
 * a test compares this list with schema.prisma.
 */
export const PERSONAL_DATA_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  gender: true,
  email: true,
  phone: true,
  address: true,
  city: true,
  birthdate: true,
  status: true,
  statusChoice: { select: { name: true } },
  tags: true,
  joinedAt: true,
  keptSince: true,
  notes: true,
  // The id only serves to find the lines of the journal; the address of the subscription is a secret.
  user: { select: { id: true, email: true, role: true, createdAt: true, lastLoginAt: true, inviteExpiresAt: true, accessRoles: { select: { name: true }, orderBy: { name: 'asc' } }, calendarSubscription: { select: { createdAt: true } }, reminderDevices: { select: { createdAt: true }, orderBy: { createdAt: 'asc' } }, directoryEntry: { select: { showPhone: true, showEmail: true, showCity: true, showBirthday: true, createdAt: true } }, _count: { select: { tasks: true, pathwayFollowUps: true } } } },
  household: { select: { role: true, createdAt: true, household: { select: { name: true } } } },
  assignments: {
    select: { position: true, status: true, plan: { select: { title: true, date: true } }, team: { select: { name: true } } },
    orderBy: { plan: { date: 'asc' } },
  },
  planItems: { select: { title: true, description: true, technicalNotes: true, plan: { select: { title: true, date: true } } }, orderBy: { plan: { date: 'asc' } } },
  teamsLed: { select: { name: true }, orderBy: { name: 'asc' } },
  unavailabilities: { select: { startDate: true, endDate: true, reason: true }, orderBy: { startDate: 'asc' } },
  servicePreference: { select: { maxPerMonth: true, moments: true, withHousehold: true, serviceTypes: { select: { name: true }, orderBy: { name: 'asc' } } } },
  groupsLed: { select: { name: true }, orderBy: { name: 'asc' } },
  memberships: { select: { joinedAt: true, groupId: true, group: { select: { name: true } } }, orderBy: { joinedAt: 'asc' } },
  joinRequests: { select: { message: true, status: true, createdAt: true, reviewedAt: true, group: { select: GROUP } }, orderBy: { createdAt: 'asc' } },
  meetingResponses: { select: { answer: true, updatedAt: true, meeting: { select: { start: true, group: { select: GROUP } } } }, orderBy: { meeting: { start: 'asc' } } },
  messages: { select: { text: true, sentAt: true, group: { select: GROUP } }, orderBy: { sentAt: 'asc' } },
  registrations: {
    select: { seats: true, answer: true, status: true, createdAt: true, event: { select: { title: true, start: true, registrationQuestion: true } } },
    orderBy: { createdAt: 'asc' },
  },
  checkIns: { select: { eventName: true, date: true, checkedInAt: true, childLeftAt: true, childPickedUpBy: true }, orderBy: { date: 'asc' } },
  donations: { select: { amount: true, fund: true, method: true, date: true, recurring: true }, orderBy: { date: 'asc' } },
  announcements: {
    select: {
      kind: true,
      title: true,
      body: true,
      startDate: true,
      endDate: true,
      contact: true,
      eventDate: true,
      eventTime: true,
      location: true,
      audience: true,
      link: true,
      channels: true,
      status: true,
      rejectionReason: true,
      createdAt: true,
      reviewedAt: true,
    },
    orderBy: { createdAt: 'asc' },
  },
  eventRequests: {
    select: {
      title: true,
      start: true,
      durationMin: true,
      location: true,
      description: true,
      room: { select: { name: true } },
      status: true,
      rejectionReason: true,
      createdAt: true,
      reviewedAt: true,
    },
    orderBy: { createdAt: 'asc' },
  },
  tasks: { select: { title: true, details: true, dueDate: true, createdAt: true, doneAt: true }, orderBy: { createdAt: 'asc' } },
  // Not who is in charge: that is someone else.
  pathwayFollowUps: {
    select: {
      outcome: true,
      enteredAt: true,
      endedAt: true,
      pathway: { select: { name: true } },
      step: { select: { name: true } },
      events: { select: { kind: true, at: true, step: { select: { name: true } } }, orderBy: { id: 'asc' } },
    },
    orderBy: [{ enteredAt: 'asc' }, { id: 'asc' }],
  },
  // Not who wrote them: that is someone else.
  pastoralNotes: { select: { text: true, createdAt: true, editedAt: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  customValues: { select: { text: true, date: true, flag: true, option: { select: { name: true } }, choices: { select: { option: { select: { name: true } } }, orderBy: { option: { position: 'asc' } } }, field: { select: { name: true } } }, orderBy: { field: { position: 'asc' } } },
  formResponses: {
    select: {
      createdAt: true,
      updatedAt: true,
      form: { select: { title: true } },
      // Several lines for a question with several choices: the id tells them apart from a question with the same title.
      answers: { select: { questionId: true, text: true, date: true, flag: true, option: { select: { name: true } }, question: { select: { title: true } } }, orderBy: [{ question: { position: 'asc' } }, { id: 'asc' }] },
    },
    orderBy: { createdAt: 'asc' },
  },
} as const satisfies Prisma.PersonSelect

/** Relations never read with the others: the text of a private message is not even read for an admin. See the functions below. */
export const READ_APART = ['privateFirst', 'privateSecond', 'privateMessages', 'reportsAbout', 'reportsMade'] as const satisfies (keyof Prisma.PersonInclude)[]

export type PersonalDataRow = Prisma.PersonGetPayload<{ select: typeof PERSONAL_DATA_SELECT }>

/** Lines of the journal written by the person. `objectId` is never read: it may point to someone else. */
export const JOURNAL_SELECT = { createdAt: true, action: true, type: true } as const satisfies Prisma.JournalEntrySelect

export type JournalRow = Prisma.JournalEntryGetPayload<{ select: typeof JOURNAL_SELECT }>

/** Requests sent to departments. */
export const REQUESTS_SELECT = {
  title: true, circuitName: true, eventDate: true, createdAt: true,
  parts: { orderBy: { position: 'asc' }, select: { departmentName: true, questions: true, answers: true, state: true, history: true } },
} as const satisfies Prisma.DepartmentRequestSelect

export type RequestDataRow = Prisma.DepartmentRequestGetPayload<{ select: typeof REQUESTS_SELECT }>

/** For their author, who only knows the department: a line of the history also holds the account that wrote it, left out here. */
export const requestData = (r: RequestDataRow) => ({
  titre: r.title, circuit: r.circuitName, envoyeeLe: r.createdAt.toISOString(), dateSouhaitee: r.eventDate?.toISOString().slice(0, 10),
  volets: r.parts.map((p) => ({
    departement: p.departmentName, questions: p.questions, reponses: p.answers, etat: p.state,
    historique: (p.history as unknown as RequestMessage[]).map(({ at, action, text }) => ({ at, action, text })),
  })),
})

/** For an admin: how many there are, never what they say. */
export const requestsHidden = (count: number) => ({
  nombre: count,
  precision: count ? 'Leur contenu est privé et ne figure pas dans ce fichier : la personne le trouve dans son propre fichier de données.' : 'Aucune demande envoyée à un département.',
})

export const PRIVATE_HIDDEN = 'Ces messages sont privés : leur texte ne figure jamais dans un fichier demandé par un administrateur. La personne trouve ceux qu’elle a écrits dans son propre fichier de données.'
export const PRIVATE_RECEIVED = 'Les messages reçus appartiennent aussi à la personne qui les a écrits : ils se lisent dans l’application, à la page Messages. Un message signalé est gardé à part, et seuls les super-administrateurs le lisent.'

/** For an admin: how many there are, never what they say nor with whom. */
export const privateHidden = (sent: number, received: number) => ({ envoyes: sent, recus: received, precision: PRIVATE_HIDDEN })

export const PRIVATE_SELECT = {
  text: true, sentAt: true,
  conversation: { select: { first: { select: { id: true, firstName: true, lastName: true } }, second: { select: { id: true, firstName: true, lastName: true } } } },
} as const satisfies Prisma.PrivateMessageSelect
export const PRIVATE_REPORT_SELECT = { createdAt: true, reason: true } as const satisfies Prisma.PrivateMessageReportSelect

type PrivateRow = Prisma.PrivateMessageGetPayload<{ select: typeof PRIVATE_SELECT }>

/** For the person: what they wrote, to whom, and what they reported. */
export const privateData = (personId: string, sent: PrivateRow[], received: number, reports: Prisma.PrivateMessageReportGetPayload<{ select: typeof PRIVATE_REPORT_SELECT }>[]) => ({
  envoyes: sent.map(({ text, sentAt, conversation: { first, second } }) => {
    const to = first.id === personId ? second : first
    return { a: `${to.firstName} ${to.lastName}`.trim(), envoyeLe: instant(sentAt), texte: text }
  }),
  recus: received,
  signalements: reports.map((r) => ({ signaleLe: instant(r.createdAt), motif: r.reason })),
  precision: PRIVATE_RECEIVED,
})

/** What a custom field or a question of a form holds. */
const valueText = (v: { text: string | null; date: Date | null; flag: boolean | null; option: { name: string } | null }) => v.option?.name ?? v.text ?? day(v.date) ?? (v.flag ? 'oui' : 'non')

const JOIN_REQUEST = { pending: 'en attente', rejected: 'refusée' } as const
const ASSIGNMENT = { confirmed: 'confirmé', pending: 'en attente', declined: 'refusé' } as const
const MEETING = { yes: 'présent', no: 'absent', maybe: 'peut-être' } as const
const REGISTRATION = { confirmed: 'confirmée', waitlist: 'liste d’attente' } as const
const REQUEST = { pending: 'en attente', accepted: 'acceptée', rejected: 'refusée' } as const
const MOMENT = { morning: 'matin', afternoon: 'après-midi', evening: 'soir' } as const
const PATHWAY = { completed: 'terminé', stopped: 'arrêté' } as const
const ACTION = { create: 'création', update: 'modification', delete: 'suppression', export: 'export' } as const
const ROLE = { admin: 'administrateur', member: 'membre' } as const

export const NOTES_HIDDEN = 'Les responsables ont enregistré des notes de suivi à votre sujet. Elles ne figurent pas dans ce fichier : vous pouvez les demander à un administrateur.'
export const GROUP_HIDDEN = 'Un groupe dont vous ne faites plus partie'
export const NOTES_NONE = 'Aucune note de suivi n’est enregistrée à votre sujet.'
export const TASKS_HIDDEN = 'Les responsables ont noté des tâches à votre sujet. Elles ne figurent pas dans ce fichier : vous pouvez les demander à un administrateur.'
/** Said whether there are any or not: only those who see the gifts may know. */
export const DONATIONS_HIDDEN = 'Seules les personnes qui ont le droit « Dons » exportent les dons.'
/** Said whether there are any or not. */
export const PASTORAL_HIDDEN = 'Seules les personnes qui ont le droit « Suivi pastoral » exportent ces notes, et jamais celles qui parlent d’elles.'
export const TASKS_NONE = 'Aucune tâche n’est enregistrée à votre sujet.'

/** `admin`: includes the follow-up notes and the tasks about the person. `self`: only says whether there are any. */
export function personalData(p: PersonalDataRow, journal: JournalRow[], audience: 'admin' | 'self', { seesDonations = audience === 'self', seesPastoral = false, now = new Date() } = {}) {
  const memberOf = new Set(p.memberships.map((m) => m.groupId))
  /** Someone who left a confidential group keeps their messages and answers, but the file no longer names it. */
  const groupName = (g: { id: string; name: string; access: string }) => (audience === 'self' && g.access === 'confidential' && !memberOf.has(g.id) ? GROUP_HIDDEN : g.name)
  return {
    fichier: { contenu: 'Données conservées par Rassemble sur cette personne', genereLe: now.toISOString() },
    fiche: {
      identifiant: p.id,
      prenom: p.firstName,
      nom: p.lastName,
      genre: p.gender,
      email: p.email,
      telephone: p.phone,
      adresse: p.address,
      ville: p.city,
      dateDeNaissance: day(p.birthdate),
      statut: p.statusChoice.name,
      etiquettes: p.tags,
      arriveeLe: day(p.joinedAt),
      ficheCreeeOuGardeeLe: day(p.keptSince),
    },
    // The person's own data: they get them too, but only the fields filled in for them.
    champsPersonnalises: p.customValues.map((v) => ({ champ: v.field.name, valeur: v.choices.length ? v.choices.map((c) => c.option.name).join(', ') : valueText(v) })),
    notesDeSuivi: audience === 'admin' ? p.notes : p.notes?.trim() || p.pastoralNotes.length ? NOTES_HIDDEN : NOTES_NONE,
    ...(audience === 'admin' && { suiviPastoral: seesPastoral ? p.pastoralNotes.map((n) => ({ note: n.text, ecriteLe: instant(n.createdAt), modifieeLe: instant(n.editedAt) })) : PASTORAL_HIDDEN }),
    taches:
      audience === 'admin'
        ? p.tasks.map((t) => ({ titre: t.title, detail: t.details, dateLimite: day(t.dueDate), creeeLe: instant(t.createdAt), faiteLe: instant(t.doneAt) }))
        : p.tasks.length
          ? TASKS_HIDDEN
          : TASKS_NONE,
    compte: p.user && {
      email: p.user.email,
      role: ROLE[p.user.role],
      rolesDelegues: p.user.accessRoles.map((r) => r.name),
      creeLe: instant(p.user.createdAt),
      derniereConnexion: instant(p.user.lastLoginAt),
      lienEnCoursValableJusquAu: instant(p.user.inviteExpiresAt),
      // A number only: these tasks may be about someone else.
      nombreDeTachesConfiees: p.user._count.tasks,
      nombreDeSuivisConfies: p.user._count.pathwayFollowUps,
    },
    abonnementAgenda: p.user?.calendarSubscription ? { actif: true, creeLe: instant(p.user.calendarSubscription.createdAt) } : { actif: false },
    appareilsAvecRappels: (p.user?.reminderDevices ?? []).map((d) => ({ depuisLe: instant(d.createdAt) })),
    annuaireDesMembres: p.user?.directoryEntry
      ? {
          present: true,
          depuisLe: instant(p.user.directoryEntry.createdAt),
          montre: { telephone: p.user.directoryEntry.showPhone, email: p.user.directoryEntry.showEmail, ville: p.user.directoryEntry.showCity, jourAnniversaire: p.user.directoryEntry.showBirthday },
        }
      : { present: false },
    foyer: p.household && { nom: p.household.household.name, role: p.household.role, ajouteLe: instant(p.household.createdAt) },
    affectations: p.assignments.map((a) => ({
      culte: a.plan.title,
      date: instant(a.plan.date),
      equipe: a.team.name,
      poste: a.position,
      reponse: ASSIGNMENT[a.status],
    })),
    elementsDeDeroule: p.planItems.map((it) => ({ culte: it.plan.title, date: instant(it.plan.date), element: it.title, contenu: it.description, technique: it.technicalNotes })),
    equipesDirigees: p.teamsLed.map((t) => t.name),
    indisponibilites: p.unavailabilities.map((u) => ({ du: day(u.startDate), au: day(u.endDate), motif: u.reason })),
    preferencesDeService: p.servicePreference && { foisParMoisAuPlus: p.servicePreference.maxPerMonth, typesPreferes: p.servicePreference.serviceTypes.map((t) => t.name), momentsPreferes: p.servicePreference.moments.map((m) => MOMENT[m]), servirEnFamille: p.servicePreference.withHousehold },
    parcours: p.pathwayFollowUps.map((f) => ({
      nom: f.pathway.name,
      etat: f.outcome ? PATHWAY[f.outcome] : 'en cours',
      etape: f.step?.name ?? null,
      dansCetteEtapeDepuis: instant(f.enteredAt),
      finiLe: instant(f.endedAt),
      historique: f.events.map((e) => (e.kind === 'entered' ? { date: instant(e.at), etape: e.step?.name ?? 'étape retirée depuis' } : { date: instant(e.at), fin: PATHWAY[e.kind] })),
    })),
    groupes: p.memberships.map((m) => ({ nom: m.group.name, inscritLe: instant(m.joinedAt) })),
    demandesPourRejoindre: p.joinRequests.map((r) => ({ groupe: groupName(r.group), message: r.message, etat: JOIN_REQUEST[r.status], envoyeeLe: instant(r.createdAt), traiteeLe: instant(r.reviewedAt) })),
    groupesDiriges: p.groupsLed.map((g) => g.name),
    reponsesAuxRencontres: p.meetingResponses.map((r) => ({ groupe: groupName(r.meeting.group), date: instant(r.meeting.start), reponse: MEETING[r.answer], repondueLe: instant(r.updatedAt) })),
    messages: p.messages.map((m) => ({ groupe: groupName(m.group), envoyeLe: instant(m.sentAt), texte: m.text })),
    inscriptions: p.registrations.map((r) => ({
      evenement: r.event.title,
      date: instant(r.event.start),
      places: r.seats,
      question: r.event.registrationQuestion,
      reponse: r.answer,
      etat: REGISTRATION[r.status],
      inscritLe: instant(r.createdAt),
    })),
    reponsesAuxFormulaires: p.formResponses.map((r) => ({
      formulaire: r.form.title,
      envoyeeLe: instant(r.createdAt),
      modifieeLe: instant(r.updatedAt),
      reponses: [...new Set(r.answers.map((a) => a.questionId))].map((id) => {
        const answers = r.answers.filter((a) => a.questionId === id)
        return { question: answers[0].question.title, reponses: answers.map(valueText) }
      }),
    })),
    presences: p.checkIns.map((c) => ({ evenement: c.eventName, date: instant(c.date), arriveeEnregistreeLe: instant(c.checkedInAt), ...(c.childLeftAt && { enfantPartiLe: instant(c.childLeftAt), remisSansCodeA: c.childPickedUpBy || null }) })),
    dons: seesDonations ? p.donations.map((d) => ({ montantEnEuros: Number(d.amount), fonds: d.fund, moyen: d.method, date: instant(d.date), regulier: d.recurring })) : DONATIONS_HIDDEN,
    annonces: p.announcements.map((a) => ({
      type: a.kind === 'priere' ? 'Sujet de prière' : 'Information',
      titre: a.title,
      texte: a.body,
      diffusionDu: day(a.startDate),
      diffusionAu: day(a.endDate),
      contact: a.contact,
      dateEvenement: day(a.eventDate),
      heureEvenement: a.eventTime,
      lieu: a.location,
      public: a.audience,
      lien: a.link,
      canaux: a.channels,
      etat: REQUEST[a.status],
      motifDuRefus: a.rejectionReason,
      demandeeLe: instant(a.createdAt),
      traiteeLe: instant(a.reviewedAt),
    })),
    evenementsProposes: p.eventRequests.map((r) => ({
      titre: r.title,
      date: instant(r.start),
      dureeEnMinutes: r.durationMin,
      lieu: r.location,
      description: r.description,
      salleSouhaitee: r.room?.name ?? null,
      etat: REQUEST[r.status],
      motifDuRefus: r.rejectionReason,
      demandeLe: instant(r.createdAt),
      traiteLe: instant(r.reviewedAt),
    })),
    // An old line may have a type that no longer exists: written as stored.
    journalDeSesActions: journal.map((j) => ({ date: instant(j.createdAt), action: j.type === 'viewAs' ? 'consultation' : ACTION[j.action], objet: TYPE_LABEL[j.type as JournalType] ?? j.type })),
  }
}
