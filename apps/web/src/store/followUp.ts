import type { Pathway, PathwayFollowUp, PathwayOutcome, Task } from '@rassemble/shared'
import { api, type AutomationChanges, type AutomationInput, type PathwayInput, type PathwayUpdate, type PlacementInput, type TaskInput } from '../lib/api'
import type { Changes } from '../lib/changes'
import { byName } from '../lib/format'
import { nullify, put, type Slice } from './slice'

/** Tasks, automations and pathways. */
export interface FollowUpActions {
  // Pathways (admin). Never optimistic: someone else may have moved the same person. Refused, everything is reloaded.
  addPathway: (input: PathwayInput, id: string) => Promise<void>
  updatePathway: (id: string, input: PathwayUpdate) => Promise<void>
  removePathway: (id: string, confirmedLoss?: number) => Promise<void>
  placeInPathway: (input: PlacementInput, id: string) => Promise<void>
  assignFollowUp: (id: string, assigneeId: string | null) => Promise<void>
  moveFollowUp: (id: string, fromStepId: string, stepId: string) => Promise<void>
  endFollowUp: (id: string, outcome: PathwayOutcome) => Promise<void>
  resumeFollowUp: (id: string) => Promise<void>

  // Tasks (admin)
  addTask: (input: TaskInput, id: string) => Promise<void>
  updateTask: (id: string, patch: Changes<TaskInput>) => Promise<void>
  setTaskDone: (id: string, done: boolean) => void
  removeTask: (id: string) => void

  // Automations (admin). Never optimistic: a rule must not look saved when it is not.
  addAutomation: (input: AutomationInput, id: string) => Promise<void>
  updateAutomation: (id: string, patch: Changes<AutomationChanges>) => Promise<void>
  removeAutomation: (id: string) => Promise<void>
}

export const followUpActions: Slice<FollowUpActions> = ({ set, get, sync, answering }) => {
  const replaceTask = (task: Task) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === task.id ? task : t)) }))
  const putPathway = (pathway: Pathway) => set((s) => ({ pathways: put(s.pathways, pathway).sort(byName) }))
  const putFollowUp = (f: PathwayFollowUp) => set((s) => ({ pathwayFollowUps: put(s.pathwayFollowUps, f) }))

  return {
    // ── Tasks ──
    addTask: async (input, id) => {
      const task = await api.tasks.create({ ...input, id })
      set((s) => ({ tasks: put(s.tasks, task) }))
    },
    updateTask: async (id, patch) => {
      replaceTask(await api.tasks.update(id, nullify(patch)))
    },
    setTaskDone: (id, done) => {
      set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, doneAt: done ? new Date().toISOString() : undefined } : t)) }))
      sync(api.tasks.update(id, { done }), (task) => {
        // A refresh on Home can omit a task while it is being reopened. Check that it still exists.
        if (!task.doneAt && !get().tasks.some((t) => t.id === id)) void get().load()
        else replaceTask(task)
      })
    },
    removeTask: (id) => {
      // A page opened during the deletion may have read the row before the server removed it.
      const discard = () => set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) }))
      discard()
      sync(api.tasks.remove(id), discard)
    },

    // ── Automations ──
    addAutomation: async (input, id) => {
      const automation = await api.automations.create({ ...input, id })
      set((s) => ({ automations: put(s.automations, automation) }))
    },
    updateAutomation: async (id, patch) => {
      const automation = await api.automations.update(id, nullify(patch))
      set((s) => ({ automations: put(s.automations, automation) }))
    },
    removeAutomation: async (id) => {
      await api.automations.remove(id)
      set((s) => ({ automations: s.automations.filter((a) => a.id !== id) }))
    },

    // ── Pathways ──
    addPathway: async (input, id) => putPathway(await answering(api.pathways.create({ ...input, id }))),
    updatePathway: async (id, input) => {
      putPathway(await answering(api.pathways.update(id, input)))
      // The people of a removed step are now in another one.
      if (input.removedSteps?.length) await get().load()
    },
    removePathway: async (id, confirmedLoss) => {
      await answering(api.pathways.remove(id, confirmedLoss))
      set((s) => ({ pathways: s.pathways.filter((p) => p.id !== id), pathwayFollowUps: s.pathwayFollowUps.filter((f) => f.pathwayId !== id) }))
    },
    placeInPathway: async (input, id) => putFollowUp(await answering(api.pathways.place({ ...input, id }))),
    assignFollowUp: async (id, assigneeId) => putFollowUp(await answering(api.pathwayFollowUps.assign(id, assigneeId))),
    moveFollowUp: async (id, fromStepId, stepId) => putFollowUp(await answering(api.pathwayFollowUps.move(id, fromStepId, stepId))),
    endFollowUp: async (id, outcome) => putFollowUp(await answering(api.pathwayFollowUps.end(id, outcome))),
    resumeFollowUp: async (id) => putFollowUp(await answering(api.pathwayFollowUps.resume(id))),
  }
}
