import { useMemo } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createDemoData, defaultSundayItems, type DemoData } from '../data/mock'
import type { Assignment, AssignmentStatus, CalendarEvent, Donation, Group, Person, Plan, PlanItem } from '@rassemble/shared'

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

  // Groups
  addGroup: (input: Omit<Group, 'id'>) => string
  updateGroup: (id: string, patch: Partial<Omit<Group, 'id'>>) => void
  removeGroup: (id: string) => void
  addGroupMembers: (groupId: string, personIds: string[]) => void
  removeGroupMember: (groupId: string, personId: string) => void
  sendGroupMessage: (groupId: string, text: string) => void

  // Calendar & check-ins
  addEvent: (input: Omit<CalendarEvent, 'id'>) => string
  removeEvent: (id: string) => void
  checkIn: (input: { personId: string; eventId: string; eventName: string; date: string }) => void
  undoCheckIn: (checkInId: string) => void

  // Giving
  addDonation: (input: Omit<Donation, 'id'>) => string

  /** Demo only: switch the signed-in member (member portal). */
  setCurrentUser: (personId: string) => void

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
            groups: s.groups.map((g) => ({
              ...g,
              memberIds: g.memberIds.filter((m) => m !== id),
              leaderId: g.leaderId === id ? undefined : g.leaderId,
            })),
            groupMessages: s.groupMessages.filter((m) => m.personId !== id),
            // Keep the money in the books, but anonymise it.
            donations: s.donations.map((d) => (d.personId === id ? { ...d, personId: undefined } : d)),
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

        addGroup: (input) => {
          const id = uid()
          const memberIds = input.leaderId && !input.memberIds.includes(input.leaderId) ? [input.leaderId, ...input.memberIds] : input.memberIds
          set((s) => ({ groups: [...s.groups, { ...input, memberIds, id }] }))
          return id
        },
        updateGroup: (id, patch) =>
          set((s) => ({
            groups: s.groups.map((g) => {
              if (g.id !== id) return g
              const next = { ...g, ...patch }
              // The leader is always a member.
              if (next.leaderId && !next.memberIds.includes(next.leaderId)) next.memberIds = [next.leaderId, ...next.memberIds]
              return next
            }),
          })),
        removeGroup: (id) =>
          set((s) => ({ groups: s.groups.filter((g) => g.id !== id), groupMessages: s.groupMessages.filter((m) => m.groupId !== id) })),
        addGroupMembers: (groupId, personIds) =>
          set((s) => ({
            groups: s.groups.map((g) => (g.id === groupId ? { ...g, memberIds: [...new Set([...g.memberIds, ...personIds])] } : g)),
          })),
        removeGroupMember: (groupId, personId) =>
          set((s) => ({
            groups: s.groups.map((g) =>
              g.id === groupId
                ? { ...g, memberIds: g.memberIds.filter((m) => m !== personId), leaderId: g.leaderId === personId ? undefined : g.leaderId }
                : g,
            ),
          })),
        sendGroupMessage: (groupId, text) =>
          set((s) => ({
            groupMessages: [...s.groupMessages, { id: uid(), groupId, personId: s.currentUserId, text, sentAt: new Date().toISOString() }],
          })),

        addEvent: (input) => {
          const id = uid()
          set((s) => ({ events: [...s.events, { ...input, id }].sort((a, b) => a.start.localeCompare(b.start)) }))
          return id
        },
        removeEvent: (id) => set((s) => ({ events: s.events.filter((e) => e.id !== id) })),
        checkIn: (input) =>
          set((s) =>
            // Ignore double check-ins for the same event.
            s.checkIns.some((c) => c.personId === input.personId && c.eventId === input.eventId)
              ? s
              : { checkIns: [...s.checkIns, { ...input, id: uid(), checkedInAt: new Date().toISOString() }] },
          ),
        undoCheckIn: (checkInId) => set((s) => ({ checkIns: s.checkIns.filter((c) => c.id !== checkInId) })),

        addDonation: (input) => {
          const id = uid()
          set((s) => ({ donations: [{ ...input, id }, ...s.donations].sort((a, b) => b.date.localeCompare(a.date)) }))
          return id
        },

        setCurrentUser: (personId) => set({ currentUserId: personId }),

        resetDemoData: () => set(createDemoData()),
      }
    },
    {
      name: 'rassemble-data',
      version: 1,
      // Only persist data, never the action functions.
      partialize: ({ currentUserId, people, teams, serviceTypes, plans, checkIns, groups, groupMessages, events, donations }) => ({
        currentUserId,
        people,
        teams,
        serviceTypes,
        plans,
        checkIns,
        groups,
        groupMessages,
        events,
        donations,
      }),
    },
  ),
)

/** Lookup helper: id → person. */
export const usePeopleById = () => {
  const people = useAppStore((s) => s.people)
  return useMemo(() => new Map(people.map((p) => [p.id, p])), [people])
}
