import type {
  Allocation,
  Announcement,
  Arrangement,
  Assignment,
  CalendarEvent,
  CheckIn,
  CustomField,
  Donation,
  EventRequest,
  Form,
  FormQuestion,
  FundId,
  PaymentMethod,
  Group,
  GroupJoinRequest,
  GroupLink,
  GroupMessage,
  Headcount,
  Household,
  MeetingAnswer,
  OpenPosition,
  Pathway,
  PathwayEvent,
  PathwayFollowUp,
  Person as SharedPerson,
  PersonList,
  Plan,
  PlanItem,
  Registration,
  Resource,
  ServicePreference,
  ServiceType,
  FullSong,
  SongLink,
  Task,
  Team,
  Unavailability,
} from '@rassemble/shared'
import { initialStatus, today } from '../src/calendar/rules'
import { zonedInstant } from '../src/groups/rules'
import { DEFAULT_SERVICE_TYPES, DEFAULT_TEAMS, SABBATH_TEMPLATE } from '../src/common/defaults'

/** Demo people always have every field (only the member view of others leaves some out). */
type Person = SharedPerson & Required<Pick<SharedPerson, 'gender' | 'tags' | 'joinedAt'>>

/**
 * Demo data. Dates are computed relative to "now" so the app always shows
 * a realistic mix of past and upcoming services on first launch.
 */

// Small deterministic PRNG so the demo looks the same on every reset.
function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const slug = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '')

type PersonRow = [
  first: string,
  last: string,
  gender: 'F' | 'M',
  status: Person['status'],
  tags: string[],
  city: string,
  joined: string,
  birth: string,
]

const PEOPLE_ROWS: PersonRow[] = [
  ['Sophie', 'Martin', 'F', 'membre', ['Louange', 'Responsable'], 'Lyon 3e', '2015-09-13', '1984-04-12'],
  ['Thomas', 'Bernard', 'M', 'membre', ['Louange', 'Bénévole'], 'Villeurbanne', '2018-01-21', '1990-11-02'],
  ['Camille', 'Dubois', 'F', 'membre', ['Enfants', 'Responsable'], 'Lyon 7e', '2016-03-06', '1987-07-23'],
  ['Lucas', 'Moreau', 'M', 'membre', ['Technique', 'Responsable'], 'Bron', '2014-10-05', '1982-02-17'],
  ['Léa', 'Laurent', 'F', 'participant', ['Louange', 'Jeunes'], 'Lyon 8e', '2022-09-18', '2003-05-30'],
  ['Hugo', 'Simon', 'M', 'membre', ['Technique', 'Bénévole'], 'Vénissieux', '2019-06-09', '1995-12-08'],
  ['Chloé', 'Michel', 'F', 'membre', ['Accueil', 'Bénévole'], 'Caluire-et-Cuire', '2017-11-26', '1979-09-15'],
  ['Nathan', 'Lefebvre', 'M', 'participant', ['Louange', 'Jeunes'], 'Lyon 3e', '2023-02-12', '2004-01-19'],
  ['Emma', 'Leroy', 'F', 'membre', ['Enfants', 'Bénévole'], 'Villeurbanne', '2020-09-20', '1992-06-04'],
  ['Julien', 'Roux', 'M', 'membre', ['Conseil', 'Accueil'], 'Lyon 6e', '2012-05-13', '1975-03-28'],
  ['Manon', 'David', 'F', 'visiteur', ['Nouveau'], 'Lyon 9e', '2026-11-29', '1998-10-10'],
  ['Antoine', 'Bertrand', 'M', 'membre', ['Louange', 'Technique'], 'Oullins', '2016-08-28', '1988-08-21'],
  ['Sarah', 'Morel', 'F', 'membre', ['Accueil', 'Responsable'], 'Lyon 3e', '2013-01-06', '1981-12-01'],
  ['Maxime', 'Fournier', 'M', 'participant', ['Technique', 'Jeunes'], 'Décines', '2024-03-17', '2005-02-14'],
  ['Inès', 'Girard', 'F', 'membre', ['Louange', 'Bénévole'], 'Lyon 7e', '2021-04-04', '1996-07-07'],
  ['Paul', 'Bonnet', 'M', 'membre', ['Conseil'], 'Écully', '2010-09-12', '1968-05-19'],
  ['Claire', 'Dupont', 'F', 'membre', ['Enfants', 'Bénévole'], 'Bron', '2019-01-13', '1985-11-25'],
  ['Samuel', 'Lambert', 'M', 'membre', ['Louange', 'Conseil'], 'Lyon 4e', '2011-02-20', '1977-01-09'],
  ['Élodie', 'Fontaine', 'F', 'participant', ['Accueil'], 'Villeurbanne', '2025-05-11', '1993-03-03'],
  ['David', 'Rousseau', 'M', 'inactif', [], 'Saint-Priest', '2014-06-01', '1972-08-30'],
  ['Aïcha', 'Diallo', 'F', 'membre', ['Accueil', 'Enfants'], 'Lyon 8e', '2018-10-07', '1991-09-27'],
  ['Kevin', 'Nguyen', 'M', 'membre', ['Technique', 'Bénévole'], 'Lyon 3e', '2020-02-02', '1994-04-16'],
  ['Marie', 'Mercier', 'F', 'visiteur', ['Nouveau'], 'Tassin', '2026-12-06', '1989-06-22'],
  ['Jonathan', 'Blanc', 'M', 'visiteur', ['Nouveau', 'Jeunes'], 'Lyon 2e', '2026-12-13', '2001-12-11'],
]

const NOTES: Record<string, string> = {
  'Sophie Martin': 'Coordonne le planning de louange. Préfère être contactée par SMS.',
  'Manon David': 'Venue par une amie (Chloé Michel). Intéressée par un groupe de maison.',
  'Paul Bonnet': 'Trésorier de l’association.',
  'Jonathan Blanc': 'Étudiant, arrivé récemment à Lyon.',
}

export function createPeople(): Person[] {
  return PEOPLE_ROWS.map(([firstName, lastName, gender, status, tags, city, joinedAt, birthdate], i) => ({
    id: `p${i + 1}`,
    firstName,
    lastName,
    gender,
    status,
    tags,
    city,
    joinedAt,
    birthdate,
    email: `${slug(firstName)}.${slug(lastName)}@exemple.fr`,
    phone: `06 ${String(12 + i * 3).padStart(2, '0')} ${String((i * 37) % 100).padStart(2, '0')} ${String((i * 53 + 11) % 100).padStart(2, '0')} ${String((i * 71 + 7) % 100).padStart(2, '0')}`,
    address: `${(i * 7) % 90 + 2} ${['rue Garibaldi', 'avenue Jean Jaurès', 'rue de la République', 'cours Gambetta', 'rue Paul Bert', 'boulevard des Belges'][i % 6]}`,
    notes: NOTES[`${firstName} ${lastName}`],
  }))
}

export const TEAMS: Team[] = DEFAULT_TEAMS
export const SERVICE_TYPES: ServiceType[] = DEFAULT_SERVICE_TYPES

/** Lyrics written for the demo. "Saint est ton nom" has none, like a song created before sections existed. */
const DEMO_LYRICS: Record<string, FullSong['sections']> = {
  'Grâce infinie': [
    { type: 'couplet', number: 1, text: 'Au matin je viens à toi\nLes mains vides, le cœur ouvert\nTu m’attends sans condition\nEt ta paix couvre l’hiver' },
    { type: 'refrain', text: 'Grâce infinie, grâce pour moi\nTu relèves, tu restaures\nGrâce infinie, je chante encore' },
    { type: 'couplet', number: 2, text: 'Quand la route se fait longue\nTa lumière marche devant\nJe n’ai rien à te donner\nQue ce chant reconnaissant' },
    { type: 'refrain', text: 'Grâce infinie, grâce pour moi\nTu relèves, tu restaures\nGrâce infinie, je chante encore' },
  ],
  'Tu es fidèle': [
    { type: 'intro', text: 'Hum… hum…' },
    { type: 'couplet', number: 1, text: 'Saison après saison\nTa parole tient bon' },
    { type: 'pre-refrain', text: 'Et je sais, oui je sais' },
    { type: 'refrain', text: 'Tu es fidèle, toujours fidèle\nHier, demain, aujourd’hui' },
    { type: 'pont', text: 'Rien ne change ton amour\nRien ne change ton amour' },
    { type: 'fin', text: 'Toujours fidèle' },
  ],
  'Plus haut que tout': [
    { type: 'couplet', text: 'Plus haut que les montagnes\nPlus loin que l’horizon' },
    { type: 'refrain', text: 'Ton nom est plus haut que tout\nPlus haut que tout' },
  ],
  'Lumière du monde': [
    { type: 'couplet', number: 1, text: 'Dans la nuit une étoile\nÉclaire nos chemins' },
    { type: 'refrain', text: 'Lumière du monde, brille en nous' },
  ],
  'Ton amour demeure': [{ type: 'refrain', text: 'Ton amour demeure\nQuand tout passe, il demeure' }],
  'Je lève les yeux': [{ type: 'couplet', text: 'Je lève les yeux vers les collines\nD’où me vient le secours' }],
  'Rien ne nous séparera': [{ type: 'refrain', text: 'Ni hauteur ni profondeur\nRien ne nous séparera' }],
}

/** Invented chords, above the words or in brackets. */
const DEMO_CHARTS: Record<string, string> = {
  'Grâce infinie': 'Intro : Sol | Do/Mi | Ré4 Ré\n\nCouplet 1\nSol          Do/Mi\nTa grâce est là chaque matin\nMim7            Ré/Fa#\nElle me tient par la main',
  'Tu es fidèle': 'Refrain\n[Ré]Tu es fidèle, [La/Do#]jour après [Sim]jour\n[Sol]Si la nuit vient, je [La7]chante encore',
}
const DEMO_EXTRA_ARRANGEMENTS: Record<string, Omit<Arrangement, 'id'>[]> = {
  'Grâce infinie': [{ name: 'Acoustique', key: 'Mi', tempo: 68, link: '', chart: 'Couplet 1\nMi           La\nTa grâce est là chaque matin\nDo#m7           Si\nElle me tient par la main' }],
}

const DEMO_LINKS: Record<string, SongLink[]> = {
  'Grâce infinie': [
    { label: 'Enregistrement', url: 'https://exemple.fr/grace-infinie/audio' },
    { label: 'Partition', url: 'https://exemple.fr/grace-infinie/partition' },
  ],
}

/** Fictional songs (the demo must not reproduce real songs' lyrics). */
export const SONGS: FullSong[] = (
  [
    ['Grâce infinie', 'Collectif Rassemble', 'Sol'],
    ['Tu es fidèle', 'Élise Garnier', 'Ré'],
    ['Plus haut que tout', 'Collectif Rassemble', 'La'],
    ['Lumière du monde', 'Marc Duval', 'Mi'],
    ['Ton amour demeure', 'Élise Garnier', 'Do'],
    ['Je lève les yeux', 'Marc Duval', 'Sol'],
    ['Rien ne nous séparera', 'Collectif Rassemble', 'Ré'],
    ['Saint est ton nom', 'Élise Garnier', 'Fa'],
  ] as const
).map(([title, author, key], i) => {
  const id = `song-${i + 1}`
  const arrangements = [{ name: 'Principal', key, link: '', chart: DEMO_CHARTS[title] ?? '' }, ...(DEMO_EXTRA_ARRANGEMENTS[title] ?? [])]
  return { id, title, author, key, ccli: '', link: '', links: DEMO_LINKS[title] ?? [], sections: DEMO_LYRICS[title] ?? [], arrangements: arrangements.map((a, k) => ({ ...a, id: `${id}-arr-${k + 1}` })) }
})

const SERMONS = [
  ['Marcher dans la lumière', 'Jean 8.12'],
  ['La joie qui demeure', 'Philippiens 4.4-7'],
  ['Une espérance vivante', '1 Pierre 1.3-9'],
  ['Le bon berger', 'Psaume 23'],
  ['Semer avec patience', 'Marc 4.26-29'],
  ['L’accueil de l’autre', 'Romains 15.7'],
  ['Le don de la paix', 'Jean 14.27'],
]

let itemSeq = 0
const item = (kind: PlanItem['kind'], title: string, durationMin: number, extra: Partial<PlanItem> = {}): PlanItem => ({
  id: `it${++itemSeq}`,
  kind,
  title,
  durationMin,
  ...extra,
})

/** The Sabbath template, filled in: who holds each role, the songs, the sermon, what the technical team prepares. */
function weeklyItems(index: number, preacherId: string, hostId: string, leaderId: string, storyId: string): PlanItem[] {
  const [sermon, ref] = SERMONS[index % SERMONS.length]
  const leads: Record<string, Partial<PlanItem>> = {
    Prédicateur: { personId: preacherId },
    Chantres: { personId: leaderId },
    'Officiant 1': { personId: hostId },
    'Histoire des enfants': { personId: storyId },
    'Animateur de l’école du sabbat': { leadName: 'Un invité de la région' },
  }
  const contents: Record<string, Partial<PlanItem>> = {
    'Lecture du texte de base': { description: ref },
    Message: { description: sermon, needs: ['headsetMic', 'lectern'] },
    'Histoire pour les enfants': {
      needs: ['handheldMic'],
      technicalNotes: 'Un deuxième micro pour les réponses des enfants.',
      media: [{ label: 'Images de l’histoire', url: 'https://exemple.org/histoire' }],
    },
  }
  let songs = index * 3
  return SABBATH_TEMPLATE.map(({ kind, title, durationMin, ...rest }) =>
    item(kind, title, durationMin, { ...rest, ...(kind === 'song' && { songId: SONGS[songs++ % SONGS.length].id }), ...(rest.role && leads[rest.role]), ...contents[title] }),
  )
}

function prayerItems(hostId: string): PlanItem[] {
  return [
    item('header', 'Ouverture', 0),
    item('song', 'Temps de louange', 15),
    item('item', 'Partage de sujets de prière', 15, { personId: hostId }),
    item('header', 'Prière', 0),
    item('item', 'Prière en petits groupes', 30),
    item('item', 'Prière pour la ville', 15),
    item('item', 'Clôture', 5, { personId: hostId }),
  ]
}

/** Date at `weekOffset` weeks from this week's `weekday` (0 = Sunday), at hh:mm. */
function weekdayAt(weekOffset: number, weekday: number, hh: number, mm: number) {
  const d = new Date()
  d.setHours(hh, mm, 0, 0)
  const diff = (weekday - d.getDay() + 7) % 7
  d.setDate(d.getDate() + diff + weekOffset * 7)
  return d
}

/** A few upcoming absences, so conflicts show up when scheduling. */
function createUnavailabilities(byName: (first: string) => string): Unavailability[] {
  const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const saturday = (w: number) => weekdayAt(w, 6, 12, 0)
  const plusDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12)
  return [
    { id: 'un-1', personId: byName('Inès'), startDate: day(plusDays(saturday(2), -2)), endDate: day(plusDays(saturday(2), 5)), reason: 'Vacances' },
    { id: 'un-2', personId: byName('Kevin'), startDate: day(saturday(1)), endDate: day(saturday(1)), reason: 'Mariage familial' },
    { id: 'un-3', personId: byName('Sophie'), startDate: day(saturday(3)), endDate: day(saturday(3)), reason: '' },
  ]
}

/** Far-away services, where the demo planning still has gaps. */
const OPEN_POSITIONS: OpenPosition[] = [
  { id: 'op-1', planId: 'plan-dim-5', teamId: 'team-louange', position: 'Chœurs', seats: 3 },
  { id: 'op-2', planId: 'plan-dim-7', teamId: 'team-louange', position: 'Chant principal', seats: 1 },
  { id: 'op-3', planId: 'plan-dim-7', teamId: 'team-louange', position: 'Chœurs', seats: 3 },
  { id: 'op-4', planId: 'plan-dim-7', teamId: 'team-accueil', position: 'Café', seats: 2 },
]

export interface DemoData {
  /** The signed-in person (used by chat and the member portal). */
  currentUserId: string
  people: Person[]
  teams: Team[]
  serviceTypes: ServiceType[]
  plans: Plan[]
  openPositions: OpenPosition[]
  songs: FullSong[]
  unavailabilities: Unavailability[]
  servicePreferences: ServicePreference[]
  checkIns: CheckIn[]
  groups: Group[]
  groupMessages: GroupMessage[]
  privateMessages: DemoPrivateMessage[]
  groupMeetings: DemoMeeting[]
  groupLinks: GroupLink[]
  groupRequests: GroupJoinRequest[]
  events: CalendarEvent[]
  resources: Resource[]
  registrations: Registration[]
  allocations: Allocation[]
  donations: Donation[]
  announcements: Announcement[]
  eventRequests: EventRequest[]
  households: Household[]
  headcounts: Headcount[]
  personLists: PersonList[]
  tasks: DemoTask[]
  customFields: CustomField[]
  customValues: DemoCustomValue[]
  pathways: Pathway[]
  pathwayFollowUps: DemoFollowUp[]
  forms: Form[]
  formResponses: DemoFormResponse[]
}

/** As stored: one column by type of field, or the ticked choices. */
export type DemoCustomValue = { personId: string; fieldId: string; text?: string; date?: Date; flag?: boolean; optionId?: string; choices?: string[] }

const SIZES = ['S', 'M', 'L', 'XL'].map((name, i) => ({ id: `00000000-0000-4000-8000-00000000000${i + 1}`, name }))

const LANGUAGES = ['Français', 'Créole', 'Portugais', 'Anglais'].map((name, i) => ({ id: `00000000-0000-4000-8000-00000000001${i + 1}`, name }))

const CUSTOM_FIELDS: CustomField[] = [
  { id: 'champ-metier', name: 'Métier', type: 'text', options: [] },
  { id: 'champ-permis', name: 'Permis de conduire', type: 'boolean', options: [] },
  { id: 'champ-tshirt', name: 'Taille de t-shirt', type: 'choice', options: SIZES },
  { id: 'champ-langues', name: 'Langues parlées', type: 'choices', options: LANGUAGES },
  { id: 'champ-charte', name: 'Charte des bénévoles signée le', type: 'date', options: [] },
]

/** "No" for Kevin, nothing for the others: two different answers. */
const createCustomValues = (byName: (first: string) => string): DemoCustomValue[] => [
  { personId: byName('Sophie'), fieldId: 'champ-metier', text: 'Graphiste' },
  { personId: byName('Sophie'), fieldId: 'champ-permis', flag: true },
  { personId: byName('Sophie'), fieldId: 'champ-tshirt', optionId: SIZES[1].id },
  { personId: byName('Sophie'), fieldId: 'champ-langues', choices: [LANGUAGES[0].id, LANGUAGES[3].id] },
  { personId: byName('Kevin'), fieldId: 'champ-permis', flag: false },
  { personId: byName('Kevin'), fieldId: 'champ-tshirt', optionId: SIZES[2].id },
  { personId: byName('Antoine'), fieldId: 'champ-charte', date: new Date('2026-09-06') },
]

/** The API only accepts UUIDs for questions and choices. */
const formId = (n: number) => `f0000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const question = (n: number, title: string, type: FormQuestion['type'], more: Partial<FormQuestion> = {}): FormQuestion => ({ id: formId(n), title, help: '', type, required: false, options: [], ...more })
const formChoices = (n: number, ...names: string[]) => names.map((name, i) => ({ id: formId(n + i), name }))

export interface DemoFormAnswer {
  questionId: string
  text?: string
  date?: Date
  flag?: boolean
  optionId?: string
}

export interface DemoFormResponse {
  formId: string
  personId: string
  createdAt: Date
  answers: DemoFormAnswer[]
}

/** One open, one closed and one draft. Sophie has not answered the open one: she can try from the portal. */
function createForms(byName: (first: string) => string): { forms: Form[]; formResponses: DemoFormResponse[] } {
  const at = (days: number) => new Date(Date.now() + days * 86_400_000)
  const [breakfast, setup, tidy] = formChoices(11, 'Petit déjeuner', 'Installation', 'Rangement')
  const [morning, afternoon] = formChoices(21, 'Matin', 'Après-midi')
  const [soup, pie] = formChoices(31, 'Soupe', 'Quiche')
  const forms: Form[] = [
    {
      id: 'form-journee',
      title: 'Coup de main pour la journée portes ouvertes',
      intro: 'Dites-nous comment vous aimeriez aider.\nVous pouvez modifier votre réponse jusqu’à la date limite.',
      deadline: today(at(21)),
      status: 'open',
      revision: 1,
      createdAt: at(-5).toISOString(),
      questions: [
        question(1, 'Qu’aimeriez-vous faire ?', 'choices', { required: true, options: [breakfast, setup, tidy] }),
        question(2, 'Quel moment préférez-vous ?', 'choice', { required: true, options: [morning, afternoon] }),
        question(3, 'Pouvez-vous apporter une table pliante ?', 'boolean'),
        question(4, 'Une idée à partager ?', 'long', { help: 'Quelques lignes suffisent.' }),
      ],
    },
    {
      id: 'form-soupe',
      title: 'Votre avis sur la soirée soupe',
      intro: '',
      status: 'closed',
      revision: 1,
      createdAt: at(-40).toISOString(),
      questions: [question(5, 'Votre plat préféré', 'choice', { required: true, options: [soup, pie] }), question(6, 'Un mot pour l’équipe', 'text')],
    },
    {
      id: 'form-sortie',
      title: 'Sortie de printemps',
      intro: '',
      status: 'draft',
      revision: 1,
      createdAt: at(-1).toISOString(),
      questions: [question(7, 'Quelle date vous convient le mieux ?', 'date', { required: true })],
    },
  ]
  const formResponses: DemoFormResponse[] = [
    {
      formId: 'form-journee',
      personId: byName('Kevin'),
      createdAt: at(-4),
      answers: [{ questionId: formId(1), optionId: setup.id }, { questionId: formId(1), optionId: tidy.id }, { questionId: formId(2), optionId: morning.id }, { questionId: formId(3), flag: true }],
    },
    {
      formId: 'form-journee',
      personId: byName('Chloé'),
      createdAt: at(-3),
      answers: [{ questionId: formId(1), optionId: breakfast.id }, { questionId: formId(2), optionId: morning.id }, { questionId: formId(3), flag: false }, { questionId: formId(4), text: 'Un coin lecture pour les enfants.\nJe peux prêter des coussins.' }],
    },
    { formId: 'form-journee', personId: byName('Hugo'), createdAt: at(-1), answers: [{ questionId: formId(1), optionId: tidy.id }, { questionId: formId(2), optionId: afternoon.id }] },
    { formId: 'form-soupe', personId: byName('Sophie'), createdAt: at(-38), answers: [{ questionId: formId(5), optionId: soup.id }, { questionId: formId(6), text: 'Merci pour l’accueil !' }] },
    { formId: 'form-soupe', personId: byName('Emma'), createdAt: at(-37), answers: [{ questionId: formId(5), optionId: pie.id }] },
  ]
  return { forms, formResponses }
}

/** Account ids only exist once the seed has created them: `mine` stands for the demo admin. */
export type DemoTask = Omit<Task, 'assigneeId'> & { mine?: boolean }

/** One late, one for today, one later, one without a date and one done. */
function createTasks(byName: (first: string) => string): DemoTask[] {
  const at = (days: number) => new Date(Date.now() + days * 86_400_000)
  const day = (days: number) => today(at(days))
  const createdAt = at(-14).toISOString()
  return [
    { id: 'tache-1', title: 'Rappeler Thomas au sujet du planning', details: 'Il préfère être appelé en fin de journée.', dueDate: day(-3), personId: byName('Thomas'), createdAt, mine: true },
    { id: 'tache-2', title: 'Commander le café pour l’accueil', details: '', dueDate: day(0), createdAt, mine: true },
    { id: 'tache-3', title: 'Relire le contrat de location de la salle', details: 'Vérifier la date de renouvellement.', dueDate: day(12), createdAt },
    { id: 'tache-4', title: 'Trier l’armoire de la régie', details: '', createdAt, mine: true },
    { id: 'tache-5', title: 'Envoyer le mot de bienvenue', details: '', dueDate: day(-6), personId: byName('Léa'), createdAt, doneAt: at(-7).toISOString() },
  ]
}

const PATHWAYS: Pathway[] = [
  {
    id: 'parcours-visiteur',
    name: 'Nouveau visiteur',
    steps: [
      { id: '00000000-0000-4000-8000-000000000101', name: 'Premier contact', days: 7 },
      { id: '00000000-0000-4000-8000-000000000102', name: 'Café de bienvenue', days: 21 },
      { id: '00000000-0000-4000-8000-000000000103', name: 'Découverte d’un groupe', days: 45 },
      { id: '00000000-0000-4000-8000-000000000104', name: 'Bilan des premiers mois' },
    ],
  },
  {
    id: 'parcours-adhesion',
    name: 'Adhésion',
    steps: [
      { id: '00000000-0000-4000-8000-000000000201', name: 'Demande reçue', days: 14 },
      { id: '00000000-0000-4000-8000-000000000202', name: 'Rencontre avec un responsable', days: 30 },
      { id: '00000000-0000-4000-8000-000000000203', name: 'Présentation à la communauté' },
    ],
  },
]

/** `mine`: given to the demo admin, as for the tasks. */
export type DemoFollowUp = Omit<PathwayFollowUp, 'assigneeId'> & { mine?: boolean }

/** Some on time, two late, one completed and one stopped. `days`: how long ago each step was entered, then the end. */
function createFollowUps(byName: (first: string) => string): DemoFollowUp[] {
  const at = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()
  const follow = (pathway: Pathway, first: string, days: number[], { end, mine }: { end?: PathwayFollowUp['outcome']; mine?: boolean } = {}): DemoFollowUp => {
    const entered = end ? days.slice(0, -1) : days
    const events: PathwayEvent[] = entered.map((d, i) => ({ kind: 'entered', stepId: pathway.steps[i].id, at: at(d) }))
    const last = events[events.length - 1]
    const ended = end && { outcome: end, endedAt: at(days[days.length - 1]) }
    return {
      id: `suivi-${pathway.id}-${byName(first)}`,
      pathwayId: pathway.id,
      personId: byName(first),
      stepId: last.stepId,
      enteredAt: last.at,
      ...ended,
      events: ended ? [...events, { kind: ended.outcome, at: ended.endedAt }] : events,
      mine,
    }
  }
  const [visitor, membership] = PATHWAYS
  return [
    follow(visitor, 'Jonathan', [3], { mine: true }),
    follow(visitor, 'Marie', [12]),
    follow(visitor, 'Manon', [22, 15], { mine: true }),
    follow(visitor, 'Élodie', [200, 190, 160, 120, 60], { end: 'completed' }),
    follow(membership, 'Nathan', [70, 40], { mine: true }),
    follow(membership, 'Léa', [5]),
    follow(membership, 'Maxime', [90, 60], { end: 'stopped' }),
  ]
}

export const RESOURCES: Resource[] = [
  { id: 'res-auditorium', name: 'Auditorium', kind: 'room', description: 'Salle principale, scène et régie.', capacity: 250, quantity: 1 },
  { id: 'res-salle-1', name: 'Salle 1', kind: 'room', description: '', capacity: 30, quantity: 1 },
  { id: 'res-salle-2', name: 'Salle 2', kind: 'room', description: 'Écran au mur.', capacity: 40, quantity: 1 },
  { id: 'res-jeunes', name: 'Salle des jeunes', kind: 'room', description: 'Sous-sol, baby-foot.', capacity: 50, quantity: 1 },
  { id: 'res-cafeteria', name: 'Cafétéria', kind: 'room', description: 'Cuisine équipée attenante.', capacity: 80, quantity: 1 },
  { id: 'res-video', name: 'Vidéoprojecteur portable', kind: 'equipment', description: 'Avec câble HDMI et rallonge.', quantity: 2 },
  { id: 'res-tables', name: 'Tables pliantes', kind: 'equipment', description: '180 × 75 cm, 8 personnes.', quantity: 20 },
  { id: 'res-sono', name: 'Sono portable', kind: 'equipment', description: 'Enceinte, table de mixage et deux micros.', quantity: 1 },
]

/** Sign-ups for the events that take them; the order of arrival decides who waits. */
function createRegistrations(events: CalendarEvent[], people: Person[], byName: (first: string) => string, rand: () => number): Registration[] {
  const out: Registration[] = []
  const active = people.filter((p) => p.status !== 'inactif')
  const signUp = (eventId: string, personIds: string[], seatsFor: (i: number) => number, answers: string[]) => {
    const event = events.find((e) => e.id === eventId)!
    const settings = event.registration!
    let confirmed = 0
    let waiting = 0
    personIds.forEach((personId, i) => {
      const seats = Math.min(settings.maxPerSignup, seatsFor(i))
      const status = initialStatus(settings.capacity ?? null, confirmed, waiting, seats)
      if (status === 'confirmed') confirmed += seats
      else waiting += 1
      const createdAt = new Date(Date.now() - (personIds.length - i) * 5 * 3_600_000).toISOString()
      out.push({ id: `reg-${eventId}-${i}`, eventId, personId, seats, answer: answers[i % answers.length] ?? '', status, createdAt })
    })
  }
  const sophie = byName('Sophie')
  const others = active.filter((p) => p.id !== sophie).map((p) => p.id)
  signUp('ev-repas', [sophie, ...others.slice(0, 11)], () => 1 + Math.floor(rand() * 4), ['Salé', 'Sucré', 'Boissons', 'Une quiche', 'Salade composée', ''])
  // Full, with two people waiting, and Sophie not signed up: she can try from the portal.
  signUp('ev-retraite', others.slice(0, 21), () => 1, ['', 'Végétarien', 'Sans gluten', '', 'Allergie aux fruits à coque', ''])
  signUp('ev-sortie', [sophie, ...others.slice(12, 21)], (i) => 1 + (i % 3), [''])
  signUp('ev-ag', others.filter((_, i) => i % 3 === 0), () => 1, [''])
  return out
}

const GROUP_LINKS: GroupLink[] = [
  { id: 'lien-maison-repas', groupId: 'g-maison-croix-rousse', title: 'Tableau des repas', url: 'https://exemple.fr/repas', note: 'Inscrivez le plat que vous apportez.' },
  { id: 'lien-maison-photos', groupId: 'g-maison-croix-rousse', title: 'Photos de la sortie de printemps', url: 'https://exemple.fr/photos', note: '' },
  { id: 'lien-louange-planning', groupId: 'g-louange', title: 'Consignes pour les répétitions', url: 'https://exemple.fr/repetitions', note: 'À relire avant samedi.' },
  { id: 'lien-ecoute', groupId: 'g-ecoute', title: 'Numéros utiles', url: 'https://exemple.fr/ecoute', note: '' },
]

export interface DemoMeeting {
  id: string
  groupId: string
  start: Date
  end: Date
  location: string
  note: string
  cancelled: boolean
  responses: { personId: string; answer: MeetingAnswer }[]
}

/** Dated meetings of two groups: one past, the next ones, one cancelled. */
function createGroupMeetings(byName: (first: string) => string): DemoMeeting[] {
  const day = (w: number, weekday: number) => {
    const d = weekdayAt(w, weekday, 12, 0)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  const meeting = (id: string, groupId: string, date: string, from: string, to: string, location: string, extra: { note?: string; cancelled?: boolean; answers?: Record<string, MeetingAnswer> } = {}): DemoMeeting => ({
    id,
    groupId,
    start: zonedInstant(date, from),
    end: zonedInstant(date, to),
    location,
    note: extra.note ?? '',
    cancelled: extra.cancelled ?? false,
    responses: Object.entries(extra.answers ?? {}).map(([first, answer]) => ({ personId: byName(first), answer })),
  })
  const maison = (n: number, w: number, extra?: Parameters<typeof meeting>[6]) =>
    meeting(`gr-maison-${n}`, 'g-maison-croix-rousse', day(w, 2), '20:00', '22:00', 'Chez Julien & Claire, Lyon 4e', extra)
  const louange = (n: number, w: number, extra?: Parameters<typeof meeting>[6]) =>
    meeting(`gr-louange-${n}`, 'g-louange', day(w, 4), '19:30', '21:30', 'Auditorium', extra)
  return [
    maison(1, -2, { answers: { Julien: 'yes', Claire: 'yes', Sophie: 'yes', Paul: 'no' } }),
    maison(2, 1, { note: 'Chacun apporte un plat à partager.', answers: { Julien: 'yes', Claire: 'yes', Manon: 'maybe', Paul: 'no' } }),
    maison(3, 3, { cancelled: true, note: 'Julien et Claire sont absents.' }),
    maison(4, 5),
    louange(1, 1, { answers: { Antoine: 'yes', Inès: 'maybe' } }),
    louange(2, 2),
  ]
}

/** Between two people, the oldest first, all conversations together. `reported`: the reason given by the one who received it. */
export interface DemoPrivateMessage {
  from: string
  to: string
  text: string
  sentAt: string
  unread?: boolean
  reported?: string
}

function createGroups(people: Person[]): Pick<DemoData, 'groups' | 'groupMessages' | 'privateMessages' | 'groupRequests'> {
  const id = (first: string) => people.find((p) => p.firstName === first)!.id
  const ids = (...firsts: string[]) => firsts.map(id)
  const withTag = (tag: string) => people.filter((p) => p.tags.includes(tag) && p.status !== 'inactif').map((p) => p.id)

  const groups: Group[] = [
    {
      id: 'g-maison-croix-rousse',
      name: 'Groupe de maison — Croix-Rousse',
      category: 'maison',
      description: 'Partage, prière et repas canadien un mardi sur deux.',
      leaderId: id('Julien'),
      schedule: 'Mardi · 20:00',
      location: 'Chez Julien & Claire, Lyon 4e',
      access: 'open',
      memberIds: ids('Julien', 'Sophie', 'Paul', 'Claire', 'Samuel', 'Manon'),
    },
    {
      id: 'g-maison-villeurbanne',
      name: 'Groupe de maison — Villeurbanne',
      category: 'maison',
      description: 'Un groupe de familles avec enfants, ambiance détendue.',
      leaderId: id('Thomas'),
      schedule: 'Jeudi · 20:00',
      location: 'Chez Thomas, Villeurbanne',
      access: 'request',
      memberIds: ids('Thomas', 'Emma', 'Élodie', 'Kevin', 'Aïcha'),
    },
    {
      id: 'g-jeunes',
      name: 'Jeunes adultes (18-30)',
      category: 'jeunes',
      description: 'Soirées, sorties et discussions autour de la foi au quotidien.',
      leaderId: id('Antoine'),
      schedule: 'Vendredi · 19:30',
      location: 'Salle des jeunes',
      access: 'open',
      memberIds: [id('Antoine'), ...withTag('Jeunes')],
    },
    {
      id: 'g-romains',
      name: 'Étude biblique — Romains',
      category: 'etude',
      description: 'Lecture suivie de l’épître aux Romains, chapitre par chapitre.',
      leaderId: id('Samuel'),
      schedule: 'Mercredi · 14:00',
      location: 'Salle 2',
      access: 'open',
      memberIds: ids('Samuel', 'Paul', 'Chloé', 'Sarah', 'Camille'),
    },
    {
      id: 'g-louange',
      name: 'Équipe louange',
      category: 'equipe',
      description: 'Coordination des répétitions et du répertoire.',
      leaderId: id('Sophie'),
      schedule: 'Jeudi · 19:30 (répétition)',
      location: 'Auditorium',
      access: 'open',
      memberIds: withTag('Louange'),
    },
    {
      id: 'g-decouverte',
      name: 'Parcours découverte',
      category: 'formation',
      description: 'Six rencontres pour découvrir la foi chrétienne et la communauté.',
      leaderId: id('Sarah'),
      schedule: 'Samedi · 12:30',
      location: 'Cafétéria',
      access: 'open',
      memberIds: [id('Sarah'), ...people.filter((p) => p.status === 'visiteur').map((p) => p.id)],
    },
    {
      id: 'g-ecoute',
      name: 'Écoute et soutien',
      category: 'etude',
      description: 'Un petit groupe discret pour traverser un moment difficile.',
      leaderId: id('Sarah'),
      schedule: 'Lundi · 18:30',
      location: 'Salle 3',
      access: 'confidential',
      memberIds: ids('Sarah', 'Samuel', 'Camille'),
    },
  ]

  const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString()
  const msgs: [string, string, string, number][] = [
    ['g-maison-croix-rousse', 'Julien', 'Bonsoir à tous ! Mardi on se retrouve chez nous, pensez à apporter un plat 🙂', 50],
    ['g-maison-croix-rousse', 'Claire', 'Je fais une quiche lorraine.', 48],
    ['g-maison-croix-rousse', 'Manon', 'Merci pour l’accueil la semaine dernière, j’ai vraiment apprécié !', 30],
    ['g-maison-croix-rousse', 'Sophie', 'Je pourrai venir un peu plus tard, vers 20h30.', 5],
    ['g-louange', 'Sophie', 'Répétition samedi à 10h. Nouveau chant au programme, les grilles sont dans le dossier partagé.', 26],
    ['g-louange', 'Antoine', 'Ça marche, je prends la guitare acoustique.', 24],
    ['g-louange', 'Inès', 'Je serai là 👍', 20],
    ['g-jeunes', 'Antoine', 'Vendredi : soirée crêpes + jeux ! Ramenez vos amis.', 72],
    ['g-jeunes', 'Léa', 'Trop bien ! Je ramène des jeux de société.', 70],
    ['g-jeunes', 'Jonathan', 'Salut, je suis nouveau à Lyon, je peux venir ?', 9],
    ['g-jeunes', 'Antoine', 'Bien sûr Jonathan, bienvenue !', 8],
    ['g-romains', 'Samuel', 'Pour mercredi : lire Romains 8, versets 18 à 39.', 40],
    ['g-decouverte', 'Sarah', 'Bienvenue dans le parcours ! Première rencontre samedi après le culte.', 100],
    ['g-decouverte', 'Marie', 'Merci, j’y serai.', 90],
  ]
  const groupMessages = msgs.map(([groupId, first, text, h], i) => ({ id: `gm${i + 1}`, groupId, personId: id(first), text, sentAt: ago(h) }))
  const privateMessages: DemoPrivateMessage[] = [
    { from: id('Claire'), to: id('Sophie'), text: 'Bonjour Sophie ! Est-ce que tu as gardé mon grand plat bleu ?', sentAt: ago(46) },
    { from: id('Sophie'), to: id('Claire'), text: 'Oui, il est chez moi. Je te le rapporte mardi.', sentAt: ago(45) },
    { from: id('Julien'), to: id('Manon'), text: 'Bonjour Manon, tu as trouvé une place pour te garer la dernière fois ?', sentAt: ago(29) },
    { from: id('Paul'), to: id('Sophie'), text: 'Je vends une armoire, une table et six chaises. Parles-en autour de toi !', sentAt: ago(28), reported: 'De la publicité, pour la troisième fois.' },
    { from: id('Manon'), to: id('Julien'), text: 'Oui, juste derrière la boulangerie !', sentAt: ago(27), unread: true },
    { from: id('Claire'), to: id('Sophie'), text: 'Parfait, merci ! Je t’apporterai la recette de la quiche.', sentAt: ago(4), unread: true },
  ]
  const groupRequests: GroupJoinRequest[] = [
    { id: 'gd1', groupId: 'g-maison-villeurbanne', personId: id('Paul'), message: 'Bonjour, j’habite maintenant tout près. Reste-t-il une place ?', status: 'pending', createdAt: ago(20) },
  ]
  return { groups, groupMessages, privateMessages, groupRequests }
}

export function createDemoData(): DemoData {
  itemSeq = 0
  const rand = mulberry32(42)
  const people = createPeople()
  const byName = (first: string) => people.find((p) => p.firstName === first)!.id

  const buildAssignments = (planId: string, serviceTypeId: string, planIdx: number, upcoming: boolean, sparse: boolean): Assignment[] => {
    const used = new Set<string>()
    const out: Assignment[] = []
    TEAMS.forEach((team, ti) => {
      if (!team.serviceTypeIds.includes(serviceTypeId)) return
      team.positions.forEach((position, pi) => {
        const pool = people.filter((p) => p.tags.includes(team.tag) && p.status !== 'inactif' && !used.has(p.id))
        if (pool.length === 0) return
        const r = rand()
        if (sparse && r < 0.3) return // leave a few open positions on far-away plans
        const person = pool[(planIdx * 2 + pi + ti) % pool.length]
        used.add(person.id)
        const s = rand()
        const status = !upcoming ? 'confirmed' : s < 0.6 ? 'confirmed' : s < 0.88 ? 'pending' : 'declined'
        out.push({ id: `${planId}-a${ti}${pi}`, personId: person.id, teamId: team.id, position, status })
      })
    })
    return out
  }

  const plans: Plan[] = []
  const preachers = [byName('Samuel'), byName('Julien'), byName('Paul')]
  const hosts = [byName('Sarah'), byName('Julien'), byName('Chloé')]
  const leaders = [byName('Sophie'), byName('Antoine'), byName('Inès')]

  // Saturdays: three in the past, five ahead.
  for (let w = -3; w <= 4; w++) {
    const idx = w + 3
    const id = `plan-dim-${idx}`
    const assignments = buildAssignments(id, 'st-celebration', idx, w >= 0, w >= 3)
    // Songs are led by whoever holds "Chant principal" on that plan.
    const leader = assignments.find((a) => a.position === 'Chant principal')?.personId ?? leaders[idx % 3]
    plans.push({
      id,
      serviceTypeId: 'st-celebration',
      title: 'Culte',
      series: idx < 4 ? 'Série : Les Psaumes' : 'Série : Un nouveau départ',
      date: weekdayAt(w, 6, 9, 30).toISOString(),
      items: weeklyItems(idx, preachers[idx % 3], hosts[idx % 3], leader, byName('Camille')),
      assignments,
    })
  }

  // Wednesday prayer evenings.
  for (let w = -1; w <= 2; w++) {
    const idx = w + 1
    const id = `plan-priere-${idx}`
    plans.push({
      id,
      serviceTypeId: 'st-priere',
      title: 'Soirée de prière',
      date: weekdayAt(w, 3, 19, 30).toISOString(),
      items: prayerItems(hosts[idx % 3]),
      assignments: buildAssignments(id, 'st-priere', idx + 10, w >= 0, false),
    })
  }

  // Christmas eve, next 24 December.
  const now = new Date()
  const xmas = new Date(now.getFullYear(), 11, 24, 18, 0)
  if (xmas.getTime() < now.getTime()) xmas.setFullYear(xmas.getFullYear() + 1)
  plans.push({
    id: 'plan-noel',
    serviceTypeId: 'st-special',
    title: 'Veillée de Noël',
    series: 'Fêtes de fin d’année',
    date: xmas.toISOString(),
    items: [
      item('header', 'Accueil', 0),
      item('item', 'Chocolat chaud & accueil des familles', 15, { personId: byName('Chloé') }),
      item('header', 'Culte', 0),
      item('song', 'Douce nuit', 4, { personId: byName('Sophie') }),
      item('song', 'Les anges dans nos campagnes', 4, { personId: byName('Sophie') }),
      item('media', 'Saynète des enfants', 12, { personId: byName('Camille') }),
      item('item', 'Lecture — Luc 2.1-20', 5),
      item('item', 'Message de Noël', 20, { personId: byName('Samuel') }),
      item('song', 'Il est né le divin enfant', 4),
      item('item', 'Bougies & prière', 6),
    ],
    assignments: buildAssignments('plan-noel', 'st-special', 20, true, false),
  })

  plans.sort((a, b) => a.date.localeCompare(b.date))

  // Check-ins for past services (drives the participation history).
  const checkIns: CheckIn[] = []
  for (const plan of plans) {
    if (plan.serviceTypeId !== 'st-celebration' || new Date(plan.date) > now) continue
    for (const p of people) {
      if (p.status === 'inactif' || p.joinedAt > plan.date.slice(0, 10)) continue
      const chance = p.status === 'visiteur' ? 0.9 : p.status === 'participant' ? 0.65 : 0.8
      if (rand() < chance) {
        checkIns.push({ id: `ci-${plan.id}-${p.id}`, personId: p.id, eventId: plan.id, eventName: plan.title, date: plan.date })
      }
    }
  }

  const events = createEvents()
  // Past youth evenings get check-ins too.
  const youth = people.filter((p) => p.tags.includes('Jeunes'))
  for (const ev of events) {
    if (ev.category !== 'jeunes' || new Date(ev.start) > now) continue
    for (const p of youth) {
      if (rand() < 0.75) checkIns.push({ id: `ci-${ev.id}-${p.id}`, personId: p.id, eventId: ev.id, eventName: ev.title, date: ev.start })
    }
  }

  const registrations = createRegistrations(events, people, byName, rand)
  return {
    currentUserId: byName('Sophie'),
    events,
    resources: RESOURCES,
    registrations,
    allocations: createAllocations(registrations),
    donations: createDonations(people, rand),
    announcements: createAnnouncements(byName),
    eventRequests: createEventRequests(byName),
    households: [
      { id: 'foyer-1', name: 'Foyer Martin', members: [{ personId: byName('Sophie'), role: 'adulte' }, { personId: byName('Lucas'), role: 'adulte' }, { personId: byName('Léa'), role: 'enfant' }] },
      { id: 'foyer-2', name: 'Foyer Bonnet', members: [{ personId: byName('Paul'), role: 'adulte' }, { personId: byName('Claire'), role: 'adulte' }] },
    ],
    headcounts: createHeadcounts(plans, events, now, rand),
    personLists: [
      { id: 'liste-18-30', name: 'De 18 à 30 ans', criteria: { age: { min: 18, max: 30 } } },
      { id: 'liste-louange-sans-foyer', name: 'Louange sans foyer', criteria: { tags: { values: ['Louange'], match: 'all' }, household: false } },
    ],
    tasks: createTasks(byName),
    customFields: CUSTOM_FIELDS,
    customValues: createCustomValues(byName),
    pathways: PATHWAYS,
    pathwayFollowUps: createFollowUps(byName),
    ...createForms(byName),
    people,
    teams: TEAMS,
    serviceTypes: SERVICE_TYPES,
    plans,
    openPositions: OPEN_POSITIONS,
    songs: SONGS,
    unavailabilities: createUnavailabilities(byName),
    servicePreferences: [
      { personId: byName('Sophie'), maxPerMonth: 2, serviceTypeIds: ['st-celebration'], moments: ['morning'], withHousehold: true },
      { personId: byName('Kevin'), maxPerMonth: 1, serviceTypeIds: [], moments: [], withHousehold: false },
      { personId: byName('Antoine'), serviceTypeIds: ['st-priere'], moments: ['evening'], withHousehold: false },
    ],
    checkIns,
    ...createGroups(people),
    groupMeetings: createGroupMeetings(byName),
    groupLinks: GROUP_LINKS,
  }
}

/** Past services and youth evenings, except the latest one, left to count. */
function createHeadcounts(plans: Plan[], events: CalendarEvent[], now: Date, rand: () => number): Headcount[] {
  const past = [
    ...plans.map((p) => ({ planId: p.id, start: p.date, usual: p.serviceTypeId === 'st-celebration' ? 110 : 25 })),
    ...events.filter((e) => e.category === 'jeunes').map((e) => ({ eventId: e.id, start: e.start, usual: 20 })),
  ]
    .filter((x) => new Date(x.start) <= now)
    .sort((a, b) => a.start.localeCompare(b.start))
  return past.slice(0, -1).map(({ start: _s, usual, ...target }, i) => {
    const total = Math.round(usual * (0.8 + rand() * 0.4))
    const children = Math.round(total * 0.2)
    // The detail is optional: missing on some of them.
    return { id: `hc-${i}`, ...target, total, ...(i % 3 !== 2 && { adults: total - children, children }) }
  })
}

function createEvents(): CalendarEvent[] {
  const at = (w: number, weekday: number, hh: number, mm = 0) => weekdayAt(w, weekday, hh, mm).toISOString()
  const events: (Omit<CalendarEvent, 'bookings'> & { bookings?: CalendarEvent['bookings'] })[] = []
  for (let w = -2; w <= 4; w++) {
    events.push({
      id: `ev-jeunes-${w + 2}`,
      title: 'Soirée jeunes',
      category: 'jeunes',
      start: at(w, 5, 19, 30),
      durationMin: 150,
      location: 'Salle des jeunes',
      checkInEnabled: true,
      bookings: [{ resourceId: 'res-jeunes', quantity: 1 }],
    })
  }
  for (let w = 0; w <= 3; w++) {
    events.push({
      id: `ev-decouverte-${w}`,
      title: 'Parcours découverte',
      category: 'formation',
      start: at(w, 6, 12, 30),
      durationMin: 90,
      location: 'Salle 1',
      description: 'Rencontre du parcours pour les nouveaux venus.',
      checkInEnabled: true,
      bookings: [{ resourceId: 'res-salle-1', quantity: 1 }],
    })
  }
  const now = new Date()
  const nextDate = (month: number, day: number, hh: number, mm = 0) => {
    const d = new Date(now.getFullYear(), month, day, hh, mm)
    if (d < now) d.setFullYear(d.getFullYear() + 1)
    return d.toISOString()
  }
  events.push(
    {
      id: 'ev-concert',
      title: 'Concert de Noël',
      category: 'communaute',
      start: at(0, 6, 20),
      durationMin: 120,
      location: 'Auditorium',
      description: 'Chorale et orchestre de l’église. Entrée libre.',
      checkInEnabled: true,
      bookings: [
        { resourceId: 'res-auditorium', quantity: 1 },
        { resourceId: 'res-sono', quantity: 1 },
      ],
    },
    {
      id: 'ev-nouvel-an',
      title: 'Veillée de prière du Nouvel An',
      category: 'priere',
      start: nextDate(11, 31, 21),
      durationMin: 180,
      location: 'Auditorium',
      checkInEnabled: false,
      bookings: [{ resourceId: 'res-auditorium', quantity: 1 }],
    },
    {
      id: 'ev-repas',
      title: 'Repas partagé',
      category: 'communaute',
      start: at(2, 6, 12, 30),
      durationMin: 120,
      location: 'Cafétéria',
      description: 'Chacun apporte un plat salé ou sucré.',
      checkInEnabled: false,
      bookings: [
        { resourceId: 'res-cafeteria', quantity: 1 },
        { resourceId: 'res-tables', quantity: 10 },
      ],
      registration: { capacity: 60, maxPerSignup: 6, question: 'Qu’apportez-vous ? (salé, sucré, boissons)', confirmedSeats: 0, waitlistSeats: 0 },
    },
    {
      id: 'ev-ag',
      title: 'Assemblée générale de l’association',
      category: 'communaute',
      start: at(4, 6, 14),
      durationMin: 150,
      location: 'Salle 2',
      description: 'Rapport moral et financier, vote du budget.',
      checkInEnabled: true,
      bookings: [
        { resourceId: 'res-salle-2', quantity: 1 },
        { resourceId: 'res-video', quantity: 1 },
      ],
      registration: { maxPerSignup: 1, question: '', confirmedSeats: 0, waitlistSeats: 0 },
    },
    {
      id: 'ev-sortie',
      title: 'Sortie au lac',
      category: 'communaute',
      start: at(3, 0, 9),
      durationMin: 540,
      location: 'Lac des Sapins',
      description: 'Départ en bus devant l’église. Pique-nique à apporter.',
      checkInEnabled: false,
      registration: { capacity: 40, maxPerSignup: 4, question: '', confirmedSeats: 0, waitlistSeats: 0 },
    },
    {
      id: 'ev-retraite',
      title: 'Journée de retraite',
      category: 'formation',
      start: at(5, 6, 9),
      durationMin: 480,
      location: 'Domaine de la Source, Saint-Genis',
      description: 'Une journée au vert : enseignements, temps personnels, repas compris.',
      checkInEnabled: true,
      bookings: [{ resourceId: 'res-sono', quantity: 1 }],
      registration: {
        capacity: 18,
        deadline: localDay(weekdayAt(4, 0, 12, 0)),
        maxPerSignup: 1,
        question: 'Allergies ou régime alimentaire ?',
        confirmedSeats: 0,
        waitlistSeats: 0,
      },
    },
  )
  return events.map((e) => ({ ...e, bookings: e.bookings ?? [] })).sort((a, b) => a.start.localeCompare(b.start))
}

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Two buses for the outing, shown to those signed up; the last two sign-ups are still to place. */
function createAllocations(registrations: Registration[]): Allocation[] {
  const slots = [
    { id: 'bus-1', name: 'Bus 1', capacity: 10 },
    { id: 'bus-2', name: 'Bus 2', capacity: 20 },
  ]
  const outing = registrations.filter((r) => r.eventId === 'ev-sortie').slice(0, -2)
  return [{ id: 'rep-bus', eventId: 'ev-sortie', name: 'Bus', shown: true, slots, placements: outing.map((r, i) => ({ registrationId: r.id, slotId: slots[i < 5 ? 0 : 1].id })) }]
}

/** Twelve months of giving: monthly standing orders, one-off gifts, yearly dues, a December peak. */
function createDonations(people: Person[], rand: () => number): Donation[] {
  const out: Donation[] = []
  const now = new Date()
  const givers = people.filter((p) => p.status === 'membre')
  const regular = givers.filter((_, i) => i % 3 !== 2) // about two thirds give monthly
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)]
  let n = 0
  const push = (d: Omit<Donation, 'id'>) => {
    if (new Date(d.date) <= now) out.push({ ...d, id: `don${++n}` })
  }

  for (let m = 11; m >= 0; m--) {
    const year = now.getFullYear()
    const month = now.getMonth() - m
    const at = (day: number, hh = 11) => new Date(year, month, day, hh, Math.floor(rand() * 60)).toISOString()
    const december = new Date(year, month, 1).getMonth() === 11

    regular.forEach((p, i) => {
      const base = [30, 50, 80, 100, 150, 200][i % 6]
      push({ personId: p.id, amount: base, fund: 'offrandes', method: 'virement', date: at(5, 9), recurring: true })
    })

    const oneOffs = december ? 26 : 12 + Math.floor(rand() * 6)
    for (let k = 0; k < oneOffs; k++) {
      const anonymous = rand() < 0.2
      const fund: FundId = rand() < 0.65 ? 'offrandes' : pick<FundId>(['missions', 'batiment', 'solidarite'])
      const method: PaymentMethod = anonymous ? 'especes' : pick<PaymentMethod>(['carte', 'carte', 'carte', 'cheque', 'especes'])
      const amount = Math.round((10 + rand() * (december ? 240 : 140)) / 5) * 5
      push({ personId: anonymous ? undefined : pick(givers).id, amount, fund, method, date: at(1 + Math.floor(rand() * 27), 10 + Math.floor(rand() * 3)), recurring: false })
    }

    // Yearly membership dues, collected in September and October.
    const monthIndex = new Date(year, month, 1).getMonth()
    if (monthIndex === 8 || monthIndex === 9) {
      givers.forEach((p, i) => {
        if ((i % 2 === 0) === (monthIndex === 8)) push({ personId: p.id, amount: 40, fund: 'cotisation', method: pick<PaymentMethod>(['virement', 'cheque']), date: at(10 + (i % 15)), recurring: false })
      })
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date))
}

/** Events proposed by members: two to review (the second wants a room already taken) and one refused. */
function createEventRequests(byName: (first: string) => string): EventRequest[] {
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()
  return [
    {
      id: 'evr-1',
      title: 'Atelier couronnes de fleurs',
      start: weekdayAt(3, 6, 14, 0).toISOString(),
      durationMin: 120,
      location: '',
      description: 'Un après-midi pour décorer la salle avant le repas partagé.',
      roomId: 'res-salle-2',
      status: 'pending',
      authorId: byName('Sophie'),
      createdAt: daysAgo(1),
    },
    {
      id: 'evr-2',
      title: 'Tournoi de baby-foot',
      start: weekdayAt(2, 5, 20, 0).toISOString(),
      durationMin: 120,
      location: '',
      description: 'Par équipes de deux, inscriptions sur place.',
      roomId: 'res-jeunes',
      status: 'pending',
      authorId: byName('Nathan'),
      createdAt: daysAgo(2),
    },
    {
      id: 'evr-3',
      title: 'Projection d’un film',
      start: weekdayAt(1, 6, 20, 0).toISOString(),
      durationMin: 150,
      location: 'Auditorium',
      description: '',
      status: 'rejected',
      rejectionReason: 'L’auditorium est en travaux ce soir-là : proposez une autre date.',
      authorId: byName('Sophie'),
      createdAt: daysAgo(6),
    },
  ]
}

/** A few announcements in every state, around today (fictional content). */
function createAnnouncements(byName: (first: string) => string): Announcement[] {
  const inDays = (n: number) => localDay(new Date(Date.now() + n * 86_400_000))
  const at = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString()
  const base = { location: '', audience: '', link: '', rejectionReason: undefined, eventDate: undefined, eventTime: undefined }
  return [
    {
      ...base,
      id: 'ann-1',
      title: 'Repas partagé de janvier',
      body: 'Après le culte, chacun apporte un plat salé ou sucré. Les boissons sont offertes.\nInscription conseillée pour prévoir les tables.',
      startDate: inDays(-3),
      endDate: inDays(12),
      contact: 'Chloé, à l’accueil',
      eventDate: inDays(13),
      eventTime: '12:30',
      location: 'Salle 2',
      audience: 'Tout le monde',
      channels: ['culte', 'portail', 'site'],
      status: 'accepted',
      authorId: byName('Chloé'),
      createdAt: at(-6),
      changedAt: at(-1),
    },
    {
      ...base,
      id: 'ann-2',
      title: 'Collecte de vêtements chauds',
      body: 'Déposez manteaux, gants et bonnets propres dans les cartons du hall. Ils seront remis à une association du quartier.',
      startDate: inDays(0),
      endDate: inDays(0),
      contact: 'Équipe solidarité',
      audience: 'Tout le monde',
      channels: ['portail'],
      status: 'accepted',
      authorId: byName('Aïcha'),
      createdAt: at(-4),
    },
    {
      ...base,
      id: 'ann-8',
      title: 'Journée de rangement du local',
      body: 'Un coup de main pour trier le matériel. Gants fournis, repas offert à midi.',
      startDate: inDays(5),
      endDate: inDays(20),
      contact: 'Équipe logistique',
      eventDate: inDays(20),
      eventTime: '09:30',
      location: 'Local',
      audience: 'Tout le monde',
      channels: ['portail'],
      status: 'accepted',
      authorId: byName('Aïcha'),
      createdAt: at(-1),
    },
    {
      ...base,
      id: 'ann-9',
      title: 'Concert de la chorale',
      body: 'Merci à toutes les personnes venues écouter la chorale.',
      startDate: inDays(-40),
      endDate: inDays(-30),
      contact: 'Équipe musique',
      eventDate: inDays(-30),
      channels: ['portail'],
      status: 'accepted',
      authorId: byName('Chloé'),
      createdAt: at(-45),
    },
    {
      ...base,
      id: 'ann-3',
      title: 'Répétition de la chorale',
      body: 'Nouvelle répétition pour préparer le culte de février. Partitions fournies.',
      startDate: inDays(2),
      endDate: inDays(9),
      contact: 'Sophie Martin',
      eventDate: inDays(10),
      eventTime: '19:00',
      location: 'Auditorium',
      audience: 'Chanteurs et musiciens',
      channels: ['culte', 'portail'],
      status: 'pending',
      authorId: byName('Sophie'),
      createdAt: at(-1),
    },
    {
      ...base,
      id: 'ann-4',
      title: 'Vente de gâteaux',
      body: 'Vente de gâteaux au profit du camp d’été des jeunes.',
      startDate: inDays(-1),
      endDate: inDays(5),
      contact: 'Sophie Martin',
      channels: ['culte'],
      status: 'rejected',
      rejectionReason: 'Une vente est déjà prévue ce mois-ci : proposez-la pour mars.',
      authorId: byName('Sophie'),
      createdAt: at(-5),
    },
    {
      ...base,
      id: 'ann-5',
      title: 'Soirée jeux de société',
      body: 'Apportez vos jeux préférés, on s’occupe du goûter.',
      startDate: inDays(1),
      endDate: inDays(8),
      contact: 'Nathan',
      eventDate: inDays(8),
      eventTime: '20:00',
      location: 'Salle des jeunes',
      audience: 'Jeunes de 15 à 25 ans',
      link: 'https://exemple.fr/jeux',
      channels: ['portail', 'site'],
      status: 'pending',
      authorId: byName('Nathan'),
      createdAt: at(-2),
    },
    {
      ...base,
      id: 'ann-6',
      title: 'Assemblée générale',
      body: 'L’assemblée générale annuelle se tiendra après le culte. Ordre du jour disponible à l’accueil.',
      startDate: inDays(20),
      endDate: inDays(34),
      contact: 'Paul Bonnet',
      eventDate: inDays(35),
      eventTime: '11:45',
      location: 'Auditorium',
      audience: 'Membres de l’association',
      channels: ['culte', 'portail'],
      status: 'accepted',
      authorId: byName('Julien'),
      createdAt: at(-3),
    },
    {
      ...base,
      id: 'ann-7',
      title: 'Prière du mardi matin',
      body: 'Un temps de prière court avant le travail, chaque mardi.',
      startDate: inDays(-2),
      endDate: inDays(20),
      contact: 'Samuel Lambert',
      channels: ['culte'],
      status: 'accepted',
      authorId: byName('Samuel'),
      createdAt: at(-7),
    },
  ]
}
