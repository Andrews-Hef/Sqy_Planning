import { type ArgumentMetadata, BadRequestException, ValidationPipe } from '@nestjs/common'
import { getMetadataStorage, IS_DATE_STRING, IS_OPTIONAL, isDateString, ValidationTypes, type ValidationError, type ValidatorOptions } from 'class-validator'
import { isClearable } from './clearable'

/** French name of every field a request may contain. Checked by validation.spec.ts: add new fields here. */
export const FIELD_LABELS: Record<string, string> = {
  action: 'Action',
  shown: 'Montrer aux inscrits',
  slotId: 'Emplacement',
  slots: 'Emplacements',
  departments: 'Départements',
  circuits: 'Circuits de validation',
  recipientIds: 'Destinataires',
  departmentId: 'Département',
  optional: 'Étape facultative',
  requires: 'Accords préalables',
  circuitId: 'Circuit de validation',
  parts: 'Volets de la demande',
  removedDepartments: 'Départements retirés',
  removedCircuits: 'Circuits retirés',
  week: 'Semaine',
  at: 'Page',
  absorbedId: 'Fiche à fusionner',
  accept: 'Acceptation',
  access: 'Entrée dans le groupe',
  accessRoleIds: 'Rôles délégués',
  address: 'Adresse',
  adults: 'Adultes',
  age: 'Tranche d’âge',
  allowDuplicate: 'Doublon autorisé',
  amount: 'Montant',
  answer: 'Réponse',
  answers: 'Réponse',
  arrangementId: 'Arrangement',
  assigneeId: 'Administrateur responsable',
  assignments: 'Affectation',
  audience: 'Public concerné',
  author: 'Auteur',
  birthdate: 'Date de naissance',
  body: 'Texte',
  before: 'Message le plus ancien',
  blocked: 'Blocage',
  bookings: 'Réservation',
  cancelled: 'Annulation',
  capacity: 'Capacité',
  category: 'Catégorie',
  ccli: 'Numéro CCLI',
  channels: 'Lieu de diffusion',
  chart: 'Grille d’accords',
  checkInEnabled: 'Pointage des arrivées',
  children: 'Enfants',
  choices: 'Valeurs à garder',
  city: 'Ville',
  color: 'Couleur',
  confirmedLoss: 'Nombre d’éléments à effacer',
  contact: 'Contact',
  contains: 'Texte à chercher',
  contents: 'Contenus ouverts',
  criteria: 'Critères',
  custom: 'Champ personnalisé',
  customChoices: 'Champs personnalisés à garder',
  customValues: 'Champ personnalisé',
  currentPassword: 'Mot de passe actuel',
  cursor: 'Page',
  date: 'Date',
  days: 'Délai conseillé en jours',
  dayCount: 'Nombre de jours',
  deadline: 'Date limite',
  defaultGender: 'Genre par défaut',
  defaultTime: 'Heure habituelle',
  defaultWeekday: 'Jour habituel',
  description: 'Description',
  details: 'Détail',
  direction: 'Sens du déplacement',
  past: 'Élément à dépasser',
  done: 'Tâche faite',
  donationUrl: 'Lien de don',
  dueDate: 'Date limite',
  durationMin: 'Durée en minutes',
  email: 'E-mail',
  empty: 'Champ non renseigné',
  enabled: 'Mise en ligne',
  endDate: 'Date de fin',
  endTime: 'Heure de fin',
  eventDate: 'Date de l’événement',
  eventId: 'Événement',
  eventIds: 'Jours choisis',
  eventName: 'Nom de l’événement',
  withId: 'Enfant de la même famille',
  code: 'Code',
  pickedUpBy: 'Personne qui vient chercher l’enfant',
  eventTime: 'Heure de l’événement',
  everyWeeks: 'Répétition',
  fieldId: 'Champ',
  file: 'Fichier',
  flag: 'Oui ou non',
  firstName: 'Prénom',
  from: 'Du',
  fromStepId: 'Étape de départ',
  fund: 'Affectation du don',
  gender: 'Genre',
  groupId: 'Groupe',
  help: 'Aide',
  household: 'Foyer',
  id: 'Identifiant',
  includeDuplicates: 'Doublons à créer',
  keepDoubtful: 'Garder les valeurs douteuses',
  completePhones: 'Compléter les téléphones',
  households: 'Foyers',
  sunsetCity: 'Ville pour les heures du sabbat',
  endpoint: 'Adresse de l’appareil',
  intro: 'Présentation',
  isDefault: 'Arrangement par défaut',
  joinedAt: 'Date d’arrivée',
  joined: 'Date d’arrivée',
  key: 'Tonalité',
  kind: 'Type',
  label: 'Nom du lien',
  lastName: 'Nom',
  leaderId: 'Responsable',
  link: 'Lien',
  links: 'Lien',
  list: 'Liste',
  location: 'Lieu',
  match: 'Étiquettes à avoir',
  mapping: 'Correspondance des colonnes',
  max: 'Âge maximum',
  maxPerMonth: 'Services par mois au plus',
  maxPerSignup: 'Places par inscription',
  members: 'Membre',
  message: 'Message',
  messages: 'Messages privés',
  method: 'Moyen de paiement',
  min: 'Âge minimum',
  missing: 'Coordonnée manquante',
  moments: 'Moments de la journée préférés',
  name: 'Nom',
  note: 'Note',
  notes: 'Notes',
  number: 'Numéro',
  repeat: 'Répétition',
  seesDonations: 'Accès aux dons',
  seesPastoral: 'Accès au suivi pastoral',
  trigger: 'Ce qui déclenche l’automatisation',
  formId: 'Formulaire',
  active: 'Automatisation active',
  listed: 'Présence dans l’annuaire',
  showPhone: 'Téléphone',
  showEmail: 'E-mail',
  showCity: 'Ville',
  showBirthday: 'Anniversaire',
  p256dh: 'Clé de l’appareil',
  auth: 'Clé de l’appareil',
  services: 'Rappels de service',
  announcements: 'Nouvelles annonces',
  occurrences: 'Nombre de dates',
  options: 'Choix',
  outcome: 'Fin du suivi',
  password: 'Mot de passe',
  permissions: 'Droits du rôle',
  personId: 'Personne',
  personIds: 'Personnes',
  phone: 'Téléphone',
  planId: 'Culte',
  position: 'Poste',
  replacement: 'Choix de remplacement',
  positions: 'Postes',
  quantity: 'Quantité',
  question: 'Question',
  questionId: 'Question',
  questions: 'Question',
  reason: 'Motif',
  recurring: 'Don régulier',
  refreshToken: 'Session',
  registration: 'Inscriptions',
  removedSteps: 'Étape à retirer',
  required: 'Réponse obligatoire',
  resourceId: 'Salle ou matériel',
  previous: 'Valeurs à l’ouverture',
  revision: 'Version des questions',
  role: 'Rôle',
  roomId: 'Salle',
  schedule: 'Horaire',
  seats: 'Nombre de places',
  sections: 'Section',
  series: 'Série',
  serviceTypeId: 'Type de culte',
  serviceTypeIds: 'Types de culte',
  showAnnouncements: 'Affichage des annonces',
  showDonation: 'Affichage du lien de don',
  songId: 'Chant',
  songKey: 'Tonalité du jour',
  posture: 'Posture',
  roles: 'Rôles',
  leadName: 'Nom du responsable',
  needs: 'Micros et matériel',
  technicalNotes: 'Commentaire pour la technique',
  media: 'À projeter',
  songs: 'Chant',
  source: 'Valeur à garder',
  start: 'Début',
  startDate: 'Date de début',
  startTime: 'Heure de début',
  status: 'Statut',
  stepId: 'Étape',
  steps: 'Étape',
  tag: 'Étiquette',
  tags: 'Étiquettes',
  teamId: 'Équipe',
  teamIds: 'Équipes',
  template: 'Étape du modèle',
  tempo: 'Tempo',
  text: 'Texte',
  title: 'Titre',
  to: 'Au',
  toStepId: 'Étape de remplacement',
  total: 'Total',
  type: 'Type',
  upTo: 'Dernier message lu',
  url: 'Adresse web',
  value: 'Valeur',
  values: 'Étiquettes',
  website: 'Site web',
  withHousehold: 'Servir en famille',
}

const count = (n: unknown) => Number(n).toLocaleString('fr-FR')

/**
 * Message of each class-validator rule, from its parameter. When a field breaks several rules only
 * the first one listed here is reported: a missing title is « obligatoire », not also « trop long ».
 */
export const RULE_MESSAGES: Record<string, (limit: unknown) => string> = {
  isArray: () => 'liste attendue',
  isDefined: () => 'champ obligatoire',
  isNotEmpty: () => 'champ obligatoire',
  isString: () => 'texte attendu',
  isBoolean: () => 'oui ou non attendu',
  isInt: () => 'nombre entier attendu',
  isNumber: () => 'nombre attendu, avec deux décimales au plus',
  isObject: () => 'format invalide',
  isIn: () => 'choix non reconnu',
  equals: () => 'choix non reconnu',
  isUuid: () => 'identifiant invalide',
  isEmail: () => 'adresse e-mail invalide',
  isUrl: () => 'adresse web invalide',
  isDateString: () => 'date invalide',
  isBase64: () => 'fichier illisible',
  matches: () => 'format invalide',
  min: (n) => `${count(n)} au minimum`,
  max: (n) => `${count(n)} au maximum`,
  minLength: (n) => `${count(n)} ${Number(n) > 1 ? 'caractères' : 'caractère'} au minimum`,
  maxLength: (n) => `${count(n)} caractères au maximum`,
  arrayMinSize: (n) => `${count(n)} au minimum dans la liste`,
  arrayMaxSize: (n) => `${count(n)} au maximum dans la liste`,
  arrayUnique: () => 'la liste contient un doublon',
  nestedValidation: () => 'format invalide',
}

const RULES = Object.keys(RULE_MESSAGES)
const rank = (rule: string) => (RULES.includes(rule) ? RULES.indexOf(rule) : RULES.length)

/** Beyond this, the answer only says how many other fields are wrong. */
const MAX_MESSAGES = 5

const rulesOf = (target: object) => getMetadataStorage().getTargetValidationMetadatas(target.constructor, '', false, false)

/** Parameter of a rule on a DTO field, e.g. 80 for @MaxLength(80). */
function ruleLimit(target: object, property: string, rule: string): unknown {
  return rulesOf(target).find((m) => m.propertyName === property && m.name === rule)?.constraints?.[0]
}

/** `sections.1.text` → « Section 2 › Texte ». */
function describePath(path: string[]) {
  const parts: string[] = []
  for (const property of path) {
    if (/^\d+$/.test(property) && parts.length) parts[parts.length - 1] += ` ${Number(property) + 1}`
    else parts.push(FIELD_LABELS[property] ?? 'Champ')
  }
  return parts.join(' › ')
}

function describe(error: ValidationError, parents: string[]): string[] {
  const path = [...parents, error.property]
  const nested = (error.children ?? []).flatMap((child) => describe(child, path))
  if (!error.constraints) return nested
  // Built by ValidationPipe itself, when the body is not an object.
  if (!error.target) return ['Requête invalide : données manquantes ou mal formées.']
  if ('whitelistValidation' in error.constraints) return [`Champ non reconnu : « ${error.property.slice(0, 40)} ».`]

  const [rule, custom] = Object.entries(error.constraints).sort(([a], [b]) => rank(a) - rank(b))[0]
  // The rules' default messages are switched off: a text here was written in the DTO, in French. Except this one, of class-validator.
  if (custom && !/^(each value in )?nested property /.test(custom)) return [parents.length ? `${describePath(parents)} : ${custom}` : custom, ...nested]
  const missing = error.value === undefined || error.value === null || error.value === ''
  const message = missing ? 'champ obligatoire' : (RULE_MESSAGES[rule]?.(ruleLimit(error.target, error.property, rule)) ?? 'valeur invalide')
  return [`${describePath(path)} : ${message}.`, ...nested]
}

export function validationMessages(errors: ValidationError[]): string[] {
  const messages = [...new Set(errors.flatMap((e) => describe(e, [])))]
  const others = messages.length - MAX_MESSAGES
  if (others <= 0) return messages
  return [...messages.slice(0, MAX_MESSAGES), others > 1 ? `Et ${others} autres erreurs.` : 'Et une autre erreur.']
}

/** What the database and the answers can write: it has no year 0. */
const FIRST_INSTANT = Date.parse('0001-01-01T00:00:00Z')
const LAST_INSTANT = Date.parse('9999-12-31T23:59:59.999Z')

/**
 * `2027-02-30`, `2027-W01` or `20270101` pass @IsDateString(), then become an invalid date or silently another day.
 * A real day may also become, once in UTC, an instant that a four-digit year cannot write: `9999-12-31T23:00:00-05:00`.
 */
function isRealDate(value: string) {
  const day = value.slice(0, 10)
  const instant = new Date(value)
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && instant.getTime() >= FIRST_INSTANT && instant.getTime() <= LAST_INSTANT && !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().startsWith(day)
}

/**
 * What the rules of the DTO let through, and must not reach the database.
 * @IsOptional() (hence PartialType) lets null through like an absent field, and the database then
 * refuses it with a 500, or `new Date(null)` stores 1970. Reports every null not marked @Clearable(),
 * and every date that does not exist.
 */
function forbiddenValues(target: object): ValidationError[] {
  const rules = rulesOf(target)
  return Object.entries(target).flatMap(([property, value]: [string, unknown]): ValidationError[] => {
    const own = rules.filter((r) => r.propertyName === property)
    // Without @IsOptional(), the field's own rules have already refused null.
    if (value === null) return own.some((r) => r.name === IS_OPTIONAL) && !own.some(isClearable) ? [{ target, property, value, constraints: { isNotEmpty: '' } }] : []
    const date = own.find((r) => r.name === IS_DATE_STRING)
    // Otherwise the rule itself has already refused it.
    if (date && isDateString(value, date.constraints?.[0]) && !isRealDate(String(value))) return [{ target, property, value, constraints: { [IS_DATE_STRING]: typeof date.message === 'string' ? date.message : '' } }]
    if (typeof value !== 'object' || !own.some((r) => r.type === ValidationTypes.NESTED_VALIDATION)) return []
    const children = Array.isArray(value) ? value.flatMap((item, i) => forbiddenIn(value, String(i), item)) : forbiddenValues(value)
    return children.length ? [{ target, property, value, children }] : []
  })
}

/** The same for one item of a list, under its index. */
function forbiddenIn(target: object, property: string, item: unknown): ValidationError[] {
  const children = typeof item === 'object' && item !== null ? forbiddenValues(item) : []
  return children.length ? [{ target, property, value: item, children }] : []
}

/** Deeper than anything the app sends. Beyond a few thousand levels, reading the body would overflow the stack. */
const MAX_DEPTH = 20

/**
 * Refuses, in any text of the request, what PostgreSQL cannot store: the NUL character, and half of
 * a two-part character (an emoji cut in the middle). Runs before the DTO rules, on addresses too.
 * Also refuses a list directly inside a list: no field expects one, and class-validator checks the items
 * of the inner list instead of refusing it, so an empty one would pass as an item without any field.
 */
function checkReadable(value: unknown, depth = 0) {
  if (typeof value === 'string') {
    if (value.includes('\0') || /\p{Surrogate}/u.test(value)) throw new BadRequestException('Un texte contient un caractère illisible : effacez-le et retapez-le.')
  } else if (typeof value === 'object' && value !== null) {
    if (depth === MAX_DEPTH || (Array.isArray(value) && value.some(Array.isArray))) throw new BadRequestException('Requête invalide : données manquantes ou mal formées.')
    for (const item of Object.values(value)) checkReadable(item, depth + 1)
  }
}

class SafeValidationPipe extends ValidationPipe {
  override async transform(value: unknown, metadata: ArgumentMetadata) {
    // 'custom' is the signed-in user, not something the request contains.
    if (metadata.type !== 'custom') checkReadable(value)
    return super.transform(value, metadata)
  }

  protected override async validate(dto: object, options?: ValidatorOptions) {
    return [...(await super.validate(dto, options)), ...forbiddenValues(dto)]
  }
}

/** Global pipe: checks request bodies against the DTOs, with messages readable by the person using the app. */
export const createValidationPipe = () =>
  new SafeValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    dismissDefaultMessages: true,
    // Needed to write the messages; only those are sent back.
    validationError: { target: true, value: true },
    exceptionFactory: (errors) => new BadRequestException(validationMessages(errors)),
  })
