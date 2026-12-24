import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common'
import type { RequestDecision, RequestDepartment, RequestSettings, RequestSettingsItem, RequestSettingsUpdate, RequestState, RequestStep, RequestSubmission } from '@rassemble/shared'
import { holds } from '../common/previous'
import { nameKey } from '../people/custom-fields'

export const DEPARTMENTS_MAX = 64
export const CIRCUITS_MAX = 100
/** The whole settings, once the changes of several administrators are put together. */
const SETTINGS_BYTES_MAX = 100 * 1024
/** Requests one person may have open. */
export const OPEN_MAX = 20

export const emptySettings = (): RequestSettings => ({ revision: 0, departments: [], circuits: [] })

const unique = (values: string[]) => new Set(values).size === values.length

export function checkRevision(current: number, sent: number) {
  if (current !== sent) throw new ConflictException('Quelqu’un d’autre a modifié ces informations. Rechargez la page avant de continuer.')
}

const withoutRevision = (key: string, value: unknown) => (key === 'revision' ? undefined : value)

/** Nothing is taken from someone else's change: refused if one of these items is no longer as it was read, unless it already holds what is sent. */
function mergeItems<T extends { id: string; name: string; revision?: number }>(current: T[], sent: T[], removed: RequestSettingsItem[], revision: number): T[] {
  const stale = (name: string) => new ConflictException(`« ${name} » vient d’être modifié ou retiré par quelqu’un d’autre. Rien n’a été enregistré : rechargez les réglages, puis refaites votre changement.`)
  const changed = sent.filter((item) => {
    const now = current.find((c) => c.id === item.id)
    if (now && holds({ ...item, revision: undefined }, { ...now, revision: undefined })) return false
    if (now?.revision !== item.revision) throw stale(now?.name ?? item.name)
    return true
  }).map((item) => ({ ...item, revision }))
  const gone = current.filter((item) => {
    const removal = removed.find((r) => r.id === item.id)
    if (removal && removal.revision !== item.revision) throw stale(item.name)
    return removal
  })
  if (!changed.length && !gone.length) return current
  return [
    ...current.filter((item) => !gone.includes(item)).map((item) => changed.find((c) => c.id === item.id) ?? item),
    ...changed.filter((item) => !current.some((c) => c.id === item.id)),
  ]
}

/** `current` with these changes; `current` itself when all of them are already saved. */
export function mergeSettings(current: RequestSettings, update: RequestSettingsUpdate): RequestSettings {
  const revision = current.revision + 1
  const departments = mergeItems(current.departments, update.departments, update.removedDepartments, revision)
  const circuits = mergeItems(current.circuits, update.circuits, update.removedCircuits, revision)
  return departments === current.departments && circuits === current.circuits ? current : { revision, departments, circuits }
}

export function checkSettings(settings: RequestSettings) {
  if (settings.departments.length > DEPARTMENTS_MAX) throw new BadRequestException(`Les réglages comptent ${DEPARTMENTS_MAX} départements au plus.`)
  if (settings.circuits.length > CIRCUITS_MAX) throw new BadRequestException(`Les réglages comptent ${CIRCUITS_MAX} circuits au plus.`)
  if (Buffer.byteLength(JSON.stringify(settings, withoutRevision)) > SETTINGS_BYTES_MAX)
    throw new BadRequestException('Les réglages dépassent 100 Kio. Réduisez les questions ou le nombre de circuits.')
  if (!unique(settings.departments.map((d) => d.id)) || !unique(settings.circuits.map((c) => c.id)))
    throw new BadRequestException('Deux éléments portent le même identifiant.')
  if (!unique(settings.departments.map((d) => nameKey(d.name)))) throw new BadRequestException('Deux départements portent le même nom.')
  if (!unique(settings.circuits.map((c) => nameKey(c.name)))) throw new BadRequestException('Deux circuits portent le même nom.')

  const departments = new Set(settings.departments.map((d) => d.id))
  for (const circuit of settings.circuits) {
    if (circuit.enabled && !circuit.steps.length) throw new BadRequestException('Un circuit ouvert doit contenir au moins une étape.')
    const steps = new Map(circuit.steps.map((step) => [step.departmentId, step]))
    if (steps.size !== circuit.steps.length) throw new BadRequestException('Un département figure deux fois dans un circuit.')
    for (const step of circuit.steps) {
      if (!departments.has(step.departmentId)) throw new BadRequestException('Un circuit utilise un département qui n’existe plus.')
      if (!unique(step.questions.map(nameKey))) throw new BadRequestException('Une question figure deux fois dans le même volet.')
      if (step.requires.some((id) => !steps.has(id))) throw new BadRequestException('Une dépendance doit viser une étape du même circuit.')
    }
    const visiting = new Set<string>()
    const visited = new Set<string>()
    const visit = (id: string) => {
      if (visiting.has(id)) throw new BadRequestException('Les dépendances d’un circuit ne peuvent pas former une boucle.')
      if (visited.has(id)) return
      visiting.add(id)
      for (const dependency of steps.get(id)!.requires) visit(dependency)
      visiting.delete(id)
      visited.add(id)
    }
    for (const id of steps.keys()) visit(id)
  }
}

/** Only configured accounts that can sign in may receive a request. The author cannot be their own recipient. */
export function recipients(department: RequestDepartment, active: ReadonlySet<string>, authorId: string) {
  return department.recipientIds.filter((id) => id !== authorId && active.has(id))
}

export function preparation(settings: RequestSettings, dto: RequestSubmission, active: ReadonlySet<string>, authorId: string) {
  checkRevision(settings.revision, dto.revision)
  const circuit = settings.circuits.find((c) => c.id === dto.circuitId && c.enabled)
  if (!circuit) throw new ConflictException('Ce circuit n’est plus disponible.')
  const answers = new Map(dto.parts.map((part) => [part.departmentId, part.answers]))
  const expected = new Set(circuit.steps.map((step) => step.departmentId))
  if (!answers.size || answers.size !== dto.parts.length || [...answers.keys()].some((id) => !expected.has(id)))
    throw new BadRequestException('La liste des volets de cette demande est invalide.')
  if (circuit.steps.some((step) => !step.optional && !answers.has(step.departmentId)))
    throw new BadRequestException('Tous les volets obligatoires doivent être renseignés.')

  const selected = circuit.steps.filter((step) => answers.has(step.departmentId))
  const departments = new Map(settings.departments.map((d) => [d.id, d]))
  const parts = selected.map((step, position) => {
    const department = departments.get(step.departmentId)!
    const recipientIds = recipients(department, active, authorId)
    if (!recipientIds.length) throw new ConflictException(`Aucun destinataire n’est disponible pour « ${department.name} ».`)
    const supplied = answers.get(step.departmentId)!
    if (supplied.length !== step.questions.length) throw new BadRequestException('Les réponses ne correspondent plus aux questions.')
    return {
      position,
      departmentId: department.id,
      departmentName: department.name,
      recipientIds,
      questions: step.questions,
      answers: supplied,
      requires: step.requires.filter((id) => answers.has(id)),
    }
  })
  return { circuitName: circuit.name, parts }
}

type Status = { departmentId: string; state: RequestState }
export const OPEN_STATES = ['pending', 'clarify'] as const satisfies RequestState[]
const isOpen = (state: RequestState) => state === 'pending' || state === 'clarify'

type Step = Status & Pick<RequestStep, 'requires'>

/** The departments whose part can no longer be accepted: refused, withdrawn, without a recipient, or waiting for one of those. */
function hopeless<T extends Step>(parts: T[], handled: (part: T) => boolean) {
  const never = new Set(parts.filter((p) => p.state === 'rejected' || p.state === 'withdrawn' || (isOpen(p.state) && !handled(p))).map((p) => p.departmentId))
  for (let size = -1; size !== never.size; ) {
    size = never.size
    for (const p of parts) if (isOpen(p.state) && p.requires.some((id) => never.has(id))) never.add(p.departmentId)
  }
  return never
}

/** What a change of recipients does to the open parts of one request: those left without anyone, and those that could still be accepted but now wait for them for ever. */
export function strandedParts<T extends Step>(parts: T[], before: (part: T) => boolean, after: (part: T) => boolean) {
  const open = parts.filter((p) => isOpen(p.state))
  const [was, is] = [hopeless(parts, before), hopeless(parts, after)]
  return {
    unassigned: open.filter((p) => before(p) && !after(p)).length,
    stuck: open.filter((p) => after(p) && is.has(p.departmentId) && !was.has(p.departmentId)).length,
  }
}

export function lossText({ unassigned, stuck }: ReturnType<typeof strandedParts>) {
  const [several, others] = [unassigned > 1, stuck > 1]
  return `${unassigned} volet${several ? 's' : ''} en cours n’${several ? 'auront' : 'aura'} plus aucun destinataire${
    stuck ? `, et ${stuck} autre${others ? 's' : ''} volet${others ? 's' : ''}, qui ${others ? 'attendent' : 'attend'} cet accord, ne ${others ? 'pourront' : 'pourra'} plus être accepté${others ? 's' : ''}` : ''
  }. Les auteurs devront refaire une demande.`
}

type Prerequisites = Pick<RequestStep, 'requires'> & { state: RequestState }

export function blocked(part: Prerequisites, siblings: Status[]) {
  return isOpen(part.state) && part.requires.some((id) => !siblings.some((p) => p.departmentId === id && p.state === 'accepted'))
}

export function decide(part: { revision: number; state: RequestState }, dto: RequestDecision, author: boolean, waiting: boolean): RequestState {
  if (author !== (dto.action === 'reply')) throw new ForbiddenException(author ? 'Vous ne pouvez pas traiter votre propre demande.' : 'Seul l’auteur peut apporter une précision.')
  checkRevision(part.revision, dto.revision)
  if (dto.action === 'reply') {
    if (part.state !== 'clarify') throw new ConflictException('Il n’y a aucune demande de précision en cours.')
  } else if (part.state !== 'pending' && !(part.state === 'clarify' && dto.action === 'reject')) {
    throw new ConflictException('Ce volet n’est pas en attente de cette décision.')
  }
  if (dto.action === 'accept' && waiting) throw new ConflictException('Une autre étape doit d’abord être acceptée.')
  if (dto.action !== 'accept' && !dto.text.trim()) throw new BadRequestException('Indiquez le texte de votre réponse.')
  switch (dto.action) {
    case 'reply': return 'pending'
    case 'clarify': return 'clarify'
    case 'accept': return 'accepted'
    case 'reject': return 'rejected'
  }
}
