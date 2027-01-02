import type { Assignment, AssignmentStatus, OpenPosition, Plan, PlanItem, PlanItemPart, ServiceType, Team, TemplateItem, Unavailability } from '@rassemble/shared'
import { api, type RoleLead, type ServicePreferenceInput, type ServiceTypeUpdate } from '../lib/api'
import type { Changes } from '../lib/changes'
import { byDate, nullify, put, uid, type Slice } from './slice'

export type PlanInput = Pick<Plan, 'serviceTypeId' | 'title' | 'series' | 'date'>
type AssignmentInput = Pick<Assignment, 'personId' | 'teamId' | 'position'>

/** The teams once exactly `teamIds` serve on this type. */
const servingOn = (teams: Team[], typeId: string, teamIds: string[]): Team[] =>
  teams.map((t) => {
    const others = t.serviceTypeIds.filter((x) => x !== typeId)
    return { ...t, serviceTypeIds: teamIds.includes(t.id) ? [...others, typeId] : others }
  })

/** Plans, volunteers and setup. Songs are in `songs.ts`. */
export interface ServicesActions {
  // Services: plans
  /** Returns its id. */
  addPlan: (input: PlanInput, id: string) => Promise<string>
  updatePlan: (id: string, patch: Changes<PlanInput>) => Promise<void>
  /** Not optimistic: refused when attendance was recorded, to someone who does not manage it. */
  removePlan: (id: string) => Promise<void>

  // Services: order of service
  addPlanItem: (planId: string, input: Omit<PlanItem, 'id'>, id: string) => Promise<void>
  updatePlanItem: (planId: string, itemId: string, patch: Changes<Omit<PlanItem, 'id'>>) => Promise<void>
  /** The content and the equipment of an item, by whoever leads it. */
  updatePlanItemPart: (planId: string, itemId: string, patch: Changes<PlanItemPart>) => Promise<void>
  /** Who leads each of these roles, for all their items. */
  fillRoles: (planId: string, roles: RoleLead[]) => Promise<void>
  removePlanItem: (planId: string, itemId: string) => void
  movePlanItem: (planId: string, itemId: string, direction: -1 | 1) => void

  // Services: following the order of service live. Not optimistic: the server's clock sets the times.
  startLive: (planId: string) => Promise<void>
  moveLive: (planId: string, from: string, direction: -1 | 1) => Promise<void>
  stopLive: (planId: string) => Promise<void>

  // Services: volunteers
  assign: (planId: string, input: AssignmentInput) => void
  setAssignmentStatus: (planId: string, assignmentId: string, status: AssignmentStatus) => void
  unassign: (planId: string, assignmentId: string) => void
  /** Schedules the lines kept from a proposal. Not optimistic: the server checks them again, all or nothing. */
  acceptProposal: (planId: string, lines: AssignmentInput[]) => Promise<void>

  // Services: open positions (admins open and close, members sign themselves up)
  openPosition: (input: Omit<OpenPosition, 'id'>, id: string) => Promise<void>
  setOpenSeats: (id: string, patch: Changes<Pick<OpenPosition, 'seats'>>) => Promise<void>
  closePosition: (id: string) => void
  /** The current user takes a seat (confirmed at once, replacing an earlier refusal on this plan). */
  signUp: (openPositionId: string) => void

  // Services: setup (admin)
  addServiceType: (input: Omit<ServiceType, 'id'>, teamIds: string[], id: string) => Promise<void>
  updateServiceType: (id: string, patch: Changes<ServiceTypeUpdate>) => Promise<void>
  /** The first one is offered for a new plan. */
  moveServiceType: (id: string, direction: -1 | 1) => Promise<void>
  /** Not optimistic: refused while the type still has plans. */
  removeServiceType: (id: string, confirmedLoss?: number) => Promise<void>
  /** Save a plan's order of service as its type's template. */
  saveTemplate: (serviceTypeId: string, items: TemplateItem[]) => Promise<void>
  addTeam: (input: Omit<Team, 'id'>, id: string) => Promise<void>
  updateTeam: (id: string, patch: Changes<Omit<Team, 'id'>>) => Promise<void>
  /** Not optimistic: refused while the team has volunteers, to someone who does not manage the planning. */
  removeTeam: (id: string, confirmedLoss?: number) => Promise<void>

  // Unavailabilities (members: their own)
  addUnavailability: (input: Omit<Unavailability, 'id'>, id: string) => Promise<void>
  removeUnavailability: (id: string) => void
  /** Changes a volunteer's preferences (members: their own). */
  saveServicePreference: (personId: string, changes: Changes<ServicePreferenceInput>) => Promise<void>
}

export const servicesActions: Slice<ServicesActions> = ({ set, get, sync }) => {
  /** Apply `fn` to a single plan, leaving the others untouched. */
  const patchPlan = (planId: string, fn: (plan: Plan) => Plan) => set((s) => ({ plans: s.plans.map((p) => (p.id === planId ? fn(p) : p)) }))
  const replacePlan = (plan: Plan) => set((s) => ({ plans: s.plans.map((p) => (p.id === plan.id ? plan : p)).sort(byDate) }))

  return {
    // ── Plans ── (the server fills the order of service from its template)
    addPlan: async (input, id) => {
      const plan = await api.plans.create({ ...input, id })
      set((s) => ({ plans: put(s.plans, plan).sort(byDate) }))
      return plan.id
    },
    updatePlan: async (id, patch) => {
      replacePlan(await api.plans.update(id, nullify(patch)))
    },
    removePlan: async (id) => {
      await api.plans.remove(id)
      set((s) => ({ plans: s.plans.filter((p) => p.id !== id), openPositions: s.openPositions.filter((o) => o.planId !== id), headcounts: s.headcounts.filter((h) => h.planId !== id) }))
    },

    addPlanItem: async (planId, input, id) => {
      replacePlan(await api.plans.addItem(planId, { ...input, id }))
    },
    updatePlanItem: async (planId, itemId, patch) => {
      replacePlan(await api.plans.updateItem(planId, itemId, nullify(patch)))
    },
    updatePlanItemPart: async (planId, itemId, patch) => {
      replacePlan(await api.plans.updatePart(planId, itemId, nullify(patch)))
    },
    fillRoles: async (planId, roles) => {
      replacePlan(await api.plans.fillRoles(planId, roles))
    },
    startLive: async (planId) => {
      replacePlan(await api.plans.startLive(planId))
    },
    moveLive: async (planId, from, direction) => {
      replacePlan(await api.plans.moveLive(planId, from, direction))
    },
    stopLive: async (planId) => {
      replacePlan(await api.plans.stopLive(planId))
    },
    removePlanItem: (planId, itemId) => {
      patchPlan(planId, (p) => ({ ...p, items: p.items.filter((it) => it.id !== itemId) }))
      sync(api.plans.removeItem(planId, itemId), replacePlan)
    },
    movePlanItem: (planId, itemId, direction) => {
      const shown = get().plans.find((p) => p.id === planId)?.items ?? []
      const past = shown[shown.findIndex((it) => it.id === itemId) + direction]?.id
      patchPlan(planId, (p) => {
        const from = p.items.findIndex((it) => it.id === itemId)
        const to = from + direction
        if (from < 0 || to < 0 || to >= p.items.length) return p
        const items = [...p.items]
        ;[items[from], items[to]] = [items[to], items[from]]
        return { ...p, items }
      })
      sync(api.plans.moveItem(planId, itemId, direction, past), replacePlan)
    },

    assign: (planId, input) => {
      const id = uid()
      patchPlan(planId, (p) => ({ ...p, assignments: [...p.assignments, { ...input, id, status: 'pending' }] }))
      sync(api.plans.assign(planId, { ...input, id }), replacePlan)
    },
    setAssignmentStatus: (planId, assignmentId, status) => {
      patchPlan(planId, (p) => ({ ...p, assignments: p.assignments.map((a) => (a.id === assignmentId ? { ...a, status } : a)) }))
      sync(api.plans.setStatus(planId, assignmentId, status), replacePlan)
    },
    unassign: (planId, assignmentId) => {
      patchPlan(planId, (p) => ({ ...p, assignments: p.assignments.filter((a) => a.id !== assignmentId) }))
      sync(api.plans.unassign(planId, assignmentId), replacePlan)
    },
    acceptProposal: async (planId, lines) => {
      replacePlan(await api.proposals.accept(planId, lines.map(({ personId, teamId, position }) => ({ personId, teamId, position }))))
    },

    // ── Open positions ──
    openPosition: async (input, id) => {
      const open = await api.openPositions.create({ ...input, id })
      set((s) => ({ openPositions: put(s.openPositions, open) }))
    },
    setOpenSeats: async (id, patch) => {
      const open = await api.openPositions.setSeats(id, patch)
      set((s) => ({ openPositions: put(s.openPositions, open) }))
    },
    closePosition: (id) => {
      set((s) => ({ openPositions: s.openPositions.filter((o) => o.id !== id) }))
      sync(api.openPositions.remove(id))
    },
    signUp: (openPositionId) => {
      const { openPositions, plans, currentUserId: personId } = get()
      const open = openPositions.find((o) => o.id === openPositionId)
      if (!open) return
      const { planId, teamId, position } = open
      const mine = plans.find((p) => p.id === planId)?.assignments.find((a) => a.personId === personId)
      const id = mine?.id ?? uid()
      patchPlan(planId, (p) => ({
        ...p,
        assignments: [...p.assignments.filter((a) => a.id !== id), { id, personId, teamId, position, status: 'confirmed' }],
      }))
      // A new id each time: with the one of the refusal, the API would take it for a request sent twice.
      sync(api.openPositions.signUp(openPositionId, mine ? uid() : id), (plan) => {
        replacePlan(plan)
        // A member only holds the songs of the plans they serve on: get those of this one.
        void get().load()
      })
    },

    // ── Services setup ──
    addServiceType: async (input, teamIds, id) => {
      const type = await api.serviceTypes.create({ ...input, id, teamIds })
      set((s) => ({ serviceTypes: put(s.serviceTypes, type), teams: servingOn(s.teams, type.id, teamIds) }))
    },
    updateServiceType: async (id, patch) => {
      const { teamIds } = patch
      const type = await api.serviceTypes.update(id, nullify(patch))
      set((s) => ({ serviceTypes: put(s.serviceTypes, type), ...(teamIds && { teams: servingOn(s.teams, id, teamIds) }) }))
    },
    moveServiceType: async (id, direction) => {
      const shown = get().serviceTypes
      const serviceTypes = await api.serviceTypes.move(id, direction, shown[shown.findIndex((t) => t.id === id) + direction]?.id)
      set({ serviceTypes })
    },
    removeServiceType: async (id, confirmedLoss) => {
      await api.serviceTypes.remove(id, confirmedLoss)
      set((s) => ({
        serviceTypes: s.serviceTypes.filter((t) => t.id !== id),
        teams: s.teams.map((t) => ({ ...t, serviceTypeIds: t.serviceTypeIds.filter((x) => x !== id) })),
        servicePreferences: s.servicePreferences.map((p) => ({ ...p, serviceTypeIds: p.serviceTypeIds.filter((x) => x !== id) })),
      }))
    },
    saveTemplate: (serviceTypeId, items) => get().updateServiceType(serviceTypeId, { template: items }),
    addTeam: async (input, id) => {
      const team = await api.teams.create({ ...input, id })
      set((s) => ({ teams: put(s.teams, team) }))
    },
    updateTeam: async (id, patch) => {
      const team = await api.teams.update(id, nullify(patch))
      set((s) => ({ teams: put(s.teams, team) }))
    },
    removeTeam: async (id, confirmedLoss) => {
      await api.teams.remove(id, confirmedLoss)
      // Its assignments are deleted with it (server cascade).
      set((s) => ({
        teams: s.teams.filter((t) => t.id !== id),
        plans: s.plans.map((p) => ({ ...p, assignments: p.assignments.filter((a) => a.teamId !== id) })),
        openPositions: s.openPositions.filter((o) => o.teamId !== id),
      }))
    },

    // ── Unavailabilities ──
    addUnavailability: async (input, id) => {
      const added = await api.unavailabilities.create({ ...input, id })
      set((s) => ({ unavailabilities: put(s.unavailabilities, added).sort((a, b) => a.startDate.localeCompare(b.startDate)) }))
    },
    removeUnavailability: (id) => {
      set((s) => ({ unavailabilities: s.unavailabilities.filter((u) => u.id !== id) }))
      sync(api.unavailabilities.remove(id))
    },
    saveServicePreference: async (personId, changes) => {
      const saved = await api.servicePreferences.save(personId, nullify(changes))
      set((s) => ({ servicePreferences: [...s.servicePreferences.filter((p) => p.personId !== saved.personId), saved] }))
    },
  }
}
