import { useMemo } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createDemoData, defaultSundayItems, type DemoData } from '../data/mock'
import type { Assignment, AssignmentStatus, Person, Plan, PlanItem } from '../types'

const uid = () => crypto.randomUUID()

type PlanInput = Pick<Plan, 'serviceTypeId' | 'title' | 'series' | 'date'>
type AssignmentInput = Pick<Assignment, 'personId' | 'teamId' | 'position'>

interface Actions {
  // People
  addPerson: (input: Omit<Person, 'id'>) => string
  updatePerson: (id: string, patch: Partial<Omit<Person, 'id'>>) => void
  removePerson: (id: string) => void

  // Services: plans
  addPlan: (input: PlanInput) => string
  updatePlan: (id: string, patch: Partial<PlanInput>) => void
  removePlan: (id: string) => void

  // Services: order of service
  addPlanItem: (planId: string, input: Omit<PlanItem, 'id'>) => void
  updatePlanItem: (planId: string, itemId: string, patch: Partial<Omit<PlanItem, 'id'>>) => void
  removePlanItem: (planId: string, itemId: string) => void
  movePlanItem: (planId: string, itemId: string, direction: -1 | 1) => void

  // Services: volunteers
  assign: (planId: string, input: AssignmentInput) => void
  setAssignmentStatus: (planId: string, assignmentId: string, status: AssignmentStatus) => void
  unassign: (planId: string, assignmentId: string) => void

  resetDemoData: () => void
}

export type AppState = DemoData & Actions

export const useAppStore = create<AppState>()(
  persist(
    (set) => {
      /** Apply `fn` to a single plan, leaving the others untouched. */
      const patchPlan = (planId: string, fn: (plan: Plan) => Plan) =>
        set((s) => ({ plans: s.plans.map((p) => (p.id === planId ? fn(p) : p)) }))

      return {
        ...createDemoData(),

        addPerson: (input) => {
          const id = uid()
          set((s) => ({ people: [...s.people, { ...input, id }] }))
          return id
        },
        updatePerson: (id, patch) =>
          set((s) => ({ people: s.people.map((p) => (p.id === id ? { ...p, ...patch } : p)) })),
        removePerson: (id) =>
          set((s) => ({
            people: s.people.filter((p) => p.id !== id),
            checkIns: s.checkIns.filter((c) => c.personId !== id),
            plans: s.plans.map((plan) => ({
              ...plan,
              assignments: plan.assignments.filter((a) => a.personId !== id),
              items: plan.items.map((it) => (it.personId === id ? { ...it, personId: undefined } : it)),
            })),
          })),

        addPlan: (input) => {
          const id = uid()
          const items =
            input.serviceTypeId === 'st-dimanche'
              ? defaultSundayItems().map((it) => ({ ...it, id: uid() }))
              : [{ id: uid(), kind: 'header' as const, title: 'Déroulé', durationMin: 0 }]
          set((s) => ({
            plans: [...s.plans, { ...input, id, items, assignments: [] }].sort((a, b) => a.date.localeCompare(b.date)),
          }))
          return id
        },
        updatePlan: (id, patch) =>
          set((s) => ({
            plans: s.plans.map((p) => (p.id === id ? { ...p, ...patch } : p)).sort((a, b) => a.date.localeCompare(b.date)),
          })),
        removePlan: (id) => set((s) => ({ plans: s.plans.filter((p) => p.id !== id) })),

        addPlanItem: (planId, input) =>
          patchPlan(planId, (p) => ({ ...p, items: [...p.items, { ...input, id: uid() }] })),
        updatePlanItem: (planId, itemId, patch) =>
          patchPlan(planId, (p) => ({
            ...p,
            items: p.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
          })),
        removePlanItem: (planId, itemId) =>
          patchPlan(planId, (p) => ({ ...p, items: p.items.filter((it) => it.id !== itemId) })),
        movePlanItem: (planId, itemId, direction) =>
          patchPlan(planId, (p) => {
            const from = p.items.findIndex((it) => it.id === itemId)
            const to = from + direction
            if (from < 0 || to < 0 || to >= p.items.length) return p
            const items = [...p.items]
            ;[items[from], items[to]] = [items[to], items[from]]
            return { ...p, items }
          }),

        assign: (planId, input) =>
          patchPlan(planId, (p) => ({
            ...p,
            assignments: [...p.assignments, { ...input, id: uid(), status: 'pending' }],
          })),
        setAssignmentStatus: (planId, assignmentId, status) =>
          patchPlan(planId, (p) => ({
            ...p,
            assignments: p.assignments.map((a) => (a.id === assignmentId ? { ...a, status } : a)),
          })),
        unassign: (planId, assignmentId) =>
          patchPlan(planId, (p) => ({ ...p, assignments: p.assignments.filter((a) => a.id !== assignmentId) })),

        resetDemoData: () => set(createDemoData()),
      }
    },
    {
      name: 'rassemble-data',
      version: 1,
      // Only persist data, never the action functions.
      partialize: ({ people, teams, serviceTypes, plans, checkIns }) => ({ people, teams, serviceTypes, plans, checkIns }),
    },
  ),
)

/** Lookup helper: id → person. */
export const usePeopleById = () => {
  const people = useAppStore((s) => s.people)
  return useMemo(() => new Map(people.map((p) => [p.id, p])), [people])
}
