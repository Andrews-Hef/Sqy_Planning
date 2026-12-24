import type { RequestCircuit, RequestDepartment, RequestSettings, RequestSettingsUpdate, RequestStep } from '@rassemble/shared'
import { changedFields } from '../../../lib/changes'
import { exceedsRequestSize } from '../../../lib/requestSize'
import { normalize } from '../../../lib/format'

export const REQUEST_LIMITS = {
  departments: 64,
  circuits: 100,
  recipients: 20,
  steps: 32,
  questions: 20,
  name: 100,
  description: 500,
  question: 200,
}

/** A dependency may point forward or backward in the displayed order, but never back to itself. */
export function wouldCreateCycle(steps: RequestStep[], stepId: string, prerequisiteId: string): boolean {
  const visited = new Set<string>()
  const byDepartment = new Map(steps.map((step) => [step.departmentId, step]))
  function reachesStep(id: string): boolean {
    if (id === stepId) return true
    if (visited.has(id)) return false
    visited.add(id)
    return byDepartment.get(id)?.requires.some(reachesStep) ?? false
  }
  return reachesStep(prerequisiteId)
}

/** Removing a step also removes any dependency on that step. */
export function removeStep(circuit: RequestCircuit, departmentId: string): RequestCircuit {
  return {
    ...circuit,
    steps: circuit.steps.filter((step) => step.departmentId !== departmentId)
      .map((step) => ({ ...step, requires: step.requires.filter((id) => id !== departmentId) })),
  }
}

const duplicateNames = (names: string[]) => new Set(names.map((name) => normalize(name.trim()))).size < names.length

/** The editor checks cross-tab constraints before sending the whole configuration in one operation. */
export function settingsProblem(settings: RequestSettings): string | undefined {
  if (exceedsRequestSize(trimSettings(settings))) return 'Les réglages dépassent 100 Kio. Réduisez les questions ou le nombre de circuits avant d’enregistrer.'
  const { departments, circuits } = settings
  if (departments.some((department) => !department.name.trim())) return 'Donnez un nom à chaque département.'
  if (duplicateNames(departments.map((department) => department.name))) return 'Les noms des départements doivent être distincts.'
  if (circuits.some((circuit) => !circuit.name.trim())) return 'Donnez un nom à chaque circuit.'
  if (duplicateNames(circuits.map((circuit) => circuit.name))) return 'Les noms des circuits doivent être distincts.'
  for (const circuit of circuits) {
    if (circuit.enabled && !circuit.steps.length) return `Ajoutez au moins une étape au circuit « ${circuit.name} » pour l’activer.`
    const stepIds = circuit.steps.map((step) => step.departmentId)
    for (const step of circuit.steps) {
      const department = departments.find((d) => d.id === step.departmentId)
      if (!department) return `Un département du circuit « ${circuit.name} » a été retiré.`
      if (step.questions.some((question) => !question.trim())) return `Complétez les questions de « ${department.name} » dans le circuit « ${circuit.name} ».`
      if (duplicateNames(step.questions)) return `Les questions de « ${department.name} » dans le circuit « ${circuit.name} » doivent être distinctes.`
      if (step.requires.some((id) => !stepIds.includes(id) || wouldCreateCycle(circuit.steps, step.departmentId, id))) {
        return `Vérifiez les dépendances du circuit « ${circuit.name} ». Une étape ne peut pas attendre sa propre validation.`
      }
    }
  }
}

export function trimSettings(settings: RequestSettings): RequestSettings {
  return {
    ...settings,
    departments: settings.departments.map((department) => ({ ...department, name: department.name.trim() })),
    circuits: settings.circuits.map((circuit) => ({
      ...circuit,
      name: circuit.name.trim(),
      description: circuit.description.trim(),
      steps: circuit.steps.map((step) => ({ ...step, questions: step.questions.map((question) => question.trim()) })),
    })),
  }
}

type Item = RequestDepartment | RequestCircuit

const sameItem = (a: Item, b: Item) => !('item' in changedFields({ item: { ...a, revision: undefined } }, { item: { ...b, revision: undefined } }))
const find = <T extends Item>(items: T[], id: string) => items.find((item) => item.id === id)

/** Only what the draft adds, changes or removes: what others change elsewhere is left alone. */
export function settingsChanges({ base, value }: SettingsDraft): RequestSettingsUpdate {
  const [was, now] = [trimSettings(base), trimSettings(value)]
  const changed = <T extends Item>(before: T[], after: T[]) => after.filter((item) => {
    const old = find(before, item.id)
    return !old || !sameItem(old, item)
  })
  const removed = (before: Item[], after: Item[]) => before.filter((item) => !find(after, item.id)).map(({ id, revision = 0 }) => ({ id, revision }))
  return {
    departments: changed(was.departments, now.departments), circuits: changed(was.circuits, now.circuits),
    removedDepartments: removed(was.departments, now.departments), removedCircuits: removed(was.circuits, now.circuits),
  }
}

export const hasChanges = (draft: SettingsDraft) => Object.values(settingsChanges(draft)).some((items) => items.length > 0)

/**
 * The same draft on the settings somebody has just saved. Undefined when they changed or removed something this
 * draft changes too: the API would refuse it. Something that already holds what the draft says is saved, not a conflict.
 */
export function rebaseDraft(draft: SettingsDraft, latest: RequestSettings): SettingsDraft | undefined {
  if (draft.base.revision === latest.revision) return draft
  const changes = settingsChanges(draft)
  const current = trimSettings(latest)
  const taken = <T extends Item>(items: T[], now: T[]) => items.some((item) => {
    const saved = find(now, item.id)
    return saved?.revision !== item.revision && !(saved && sameItem(saved, item))
  })
  const gone = (removed: RequestSettingsUpdate['removedCircuits'], now: Item[]) => removed.some(({ id, revision }) => (find(now, id)?.revision ?? revision) !== revision)
  if (taken(changes.departments, current.departments) || taken(changes.circuits, current.circuits)
    || gone(changes.removedDepartments, current.departments) || gone(changes.removedCircuits, current.circuits)) return undefined

  const put = <T extends Item>(now: T[], changed: T[], removed: RequestSettingsUpdate['removedCircuits'], typed: T[]) => {
    // As typed, before trimming.
    const mine = changed.filter((item) => !now.some((saved) => saved.id === item.id && sameItem(saved, item))).map((item) => find(typed, item.id)!)
    return [...now.filter((item) => !removed.some((r) => r.id === item.id)).map((item) => find(mine, item.id) ?? item), ...mine.filter((item) => !find(now, item.id))]
  }
  return {
    base: latest,
    value: {
      revision: latest.revision,
      departments: put(latest.departments, changes.departments, changes.removedDepartments, draft.value.departments),
      circuits: put(latest.circuits, changes.circuits, changes.removedCircuits, draft.value.circuits),
    },
  }
}

export interface SettingsDraft {
  base: RequestSettings
  value: RequestSettings
}

/** Keep the revision at which the first edit was made, even when the server sends a newer configuration. */
export function editSettings(draft: SettingsDraft | undefined, latest: RequestSettings, update: (settings: RequestSettings) => RequestSettings): SettingsDraft {
  return { base: draft?.base ?? latest, value: update(draft?.value ?? latest) }
}

export function activeRecipients(department: RequestDepartment, activeIds: ReadonlySet<string>): string[] {
  return department.recipientIds.filter((id) => activeIds.has(id))
}

export function accessChanges(base: RequestSettings, draft: RequestSettings): string[] {
  const notices: string[] = []
  if (base.departments.some((department) => !draft.departments.some((d) => d.id === department.id))) {
    notices.push('Le retrait d’un département supprime l’accès de ses destinataires à ses demandes, y compris celles en cours.')
  }
  if (base.departments.some((department) => {
    const current = draft.departments.find((d) => d.id === department.id)
    return current && department.recipientIds.some((id) => !current.recipientIds.includes(id))
  })) {
    notices.push('Les destinataires retirés perdront l’accès aux demandes de leur département, y compris celles en cours.')
  }
  if (base.circuits.some((circuit) => circuit.enabled && !draft.circuits.some((c) => c.id === circuit.id && c.enabled))) {
    notices.push('Les circuits désactivés ou retirés disparaîtront des choix du portail. Les demandes déjà envoyées resteront consultables par les personnes autorisées.')
  }
  return notices
}
