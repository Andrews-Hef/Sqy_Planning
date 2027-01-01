import type { AutomationTrigger, CustomFieldType, CustomValueInput, Household, HouseholdMember, HouseholdRole, ImportRequest, ImportResult, MergeRequest, Person, PersonList } from '@rassemble/shared'
import { api, type CustomFieldInput } from '../lib/api'
import type { Changes } from '../lib/changes'
import { byName } from '../lib/format'
import { withoutPerson } from '../modules/groups/meetingUtils'
import { withValues } from '../modules/people/customFields'
import { withoutHouseholdMember } from '../modules/people/householdUtils'
import { withoutFollowed, withoutTaskPerson } from '../modules/tasks/taskUtils'
import { nullify, put, type Slice } from './slice'

/** Fiches, their custom fields, households and saved lists. */
export interface PeopleActions {
  // People
  /** Returns its id. `customValues`: only the custom fields that change, saved with the fiche. */
  addPerson: (input: Omit<Person, 'id'>, id: string, customValues?: CustomValueInput[]) => Promise<string>
  updatePerson: (id: string, patch: Changes<Omit<Person, 'id'>>, customValues?: CustomValueInput[]) => Promise<void>
  removePerson: (id: string) => void
  /** Not optimistic: the server revalidates the whole file, then everything is reloaded. */
  /** Starts the three years without activity again. The fiche itself does not change. */
  keepPerson: (id: string) => Promise<void>
  importPeople: (request: ImportRequest) => Promise<ImportResult>
  /** Not optimistic: all or nothing on the server, then everything is reloaded. */
  mergePeople: (id: string, request: MergeRequest) => Promise<void>

  // Custom fields (admin). Not optimistic: refused when the name is taken or a removed choice is still used.
  addCustomField: (input: CustomFieldInput & { type: CustomFieldType }, id: string) => Promise<void>
  updateCustomField: (id: string, input: Changes<CustomFieldInput>) => Promise<void>
  moveCustomField: (id: string, direction: -1 | 1) => Promise<void>
  /** Its values on every fiche are erased. */
  removeCustomField: (id: string) => Promise<void>

  // Households (admin). A household without members disappears; fiches are never deleted.
  addHousehold: (input: Omit<Household, 'id'>, id: string) => Promise<void>
  renameHousehold: (id: string, patch: Changes<Pick<Household, 'name'>>) => Promise<void>
  removeHousehold: (id: string) => void
  addHouseholdMembers: (id: string, members: HouseholdMember[]) => Promise<void>
  setHouseholdRole: (id: string, personId: string, role: HouseholdRole) => void
  removeHouseholdMember: (id: string, personId: string) => void

  // Saved lists of fiches (admin): criteria only, the server finds the people
  /** Not optimistic: refused if its group or team was deleted. Both return its id. */
  addPersonList: (input: Omit<PersonList, 'id'>, id: string) => Promise<string>
  updatePersonList: (id: string, patch: Changes<Omit<PersonList, 'id'>>) => Promise<string>
  removePersonList: (id: string) => void
}

export const peopleActions: Slice<PeopleActions> = ({ set, get, sync }) => {
  const replaceHousehold = (household: Household) => set((s) => ({ households: s.households.map((h) => (h.id === household.id ? household : h)) }))
  const putPersonList = (list: PersonList) => {
    set((s) => ({ personLists: put(s.personLists, list).sort(byName) }))
    return list.id
  }

  /** This screen is not told of its own changes: read the task that one of them has just created. */
  const readNewTasks = async (trigger: AutomationTrigger) => {
    if (get().automations.some((a) => a.active && a.trigger === trigger)) await get().load()
  }

  return {
    // ── People ──
    addPerson: async (input, id, customValues = []) => {
      const person = await api.people.create({ ...input, id, customValues })
      set((s) => ({ people: put(s.people, person), customValues: withValues(s.customValues, person.id, customValues) }))
      if (person.status === 'visiteur') await readNewTasks('newVisitor')
      return person.id
    },
    updatePerson: async (id, patch, customValues = []) => {
      const before = get().people.find((p) => p.id === id)?.status
      const person = await api.people.update(id, { ...nullify(patch), customValues })
      set((s) => ({ people: put(s.people, person), customValues: withValues(s.customValues, id, customValues) }))
      if (person.status === 'membre' && before !== 'membre') await readNewTasks('newMember')
    },
    removePerson: (id) => {
      set((s) => ({
        people: s.people.filter((p) => p.id !== id),
        checkIns: s.checkIns.filter((c) => c.personId !== id),
        registrations: s.registrations.filter((r) => r.personId !== id),
        groups: s.groups.map((g) => ({ ...g, memberIds: g.memberIds.filter((m) => m !== id), leaderId: g.leaderId === id ? undefined : g.leaderId })),
        groupMessages: s.groupMessages.filter((m) => m.personId !== id),
        groupMeetings: s.groupMeetings.map((m) => withoutPerson(m, id)),
        groupRequests: s.groupRequests.filter((r) => r.personId !== id),
        donations: s.donations.map((d) => (d.personId === id ? { ...d, personId: undefined } : d)),
        accounts: s.accounts.filter((a) => a.personId !== id),
        households: withoutHouseholdMember(s.households, id),
        tasks: withoutTaskPerson(s.tasks, id, s.accounts),
        pathwayFollowUps: withoutFollowed(s.pathwayFollowUps, id, s.accounts),
        customValues: s.customValues.filter((v) => v.personId !== id),
        unavailabilities: s.unavailabilities.filter((u) => u.personId !== id),
        servicePreferences: s.servicePreferences.filter((p) => p.personId !== id),
        teams: s.teams.map((t) => (t.leaderId === id ? { ...t, leaderId: undefined } : t)),
        plans: s.plans.map((plan) => ({
          ...plan,
          assignments: plan.assignments.filter((a) => a.personId !== id),
          items: plan.items.map((it) => (it.personId === id ? { ...it, personId: undefined } : it)),
        })),
      }))
      // Freed seats may confirm people on the waiting lists: reload to see it.
      sync(api.people.remove(id), () => void get().load())
    },
    keepPerson: async (id) => {
      await api.people.keep(id)
    },
    importPeople: async (request) => {
      const result = await api.people.import(request)
      await get().load()
      return result
    },
    mergePeople: async (id, request) => {
      await api.people.merge(id, request)
      await get().load()
    },

    // ── Custom fields ──
    addCustomField: async (input, id) => {
      const field = await api.customFields.create({ ...input, id })
      set((s) => ({ customFields: [...s.customFields.filter((f) => f.id !== field.id), field] }))
    },
    updateCustomField: async (id, input) => {
      const field = await api.customFields.update(id, input)
      set((s) => ({ customFields: s.customFields.map((f) => (f.id === id ? field : f)) }))
    },
    moveCustomField: async (id, direction) => {
      const shown = get().customFields
      const customFields = await api.customFields.move(id, direction, shown[shown.findIndex((f) => f.id === id) + direction]?.id)
      set({ customFields })
    },
    removeCustomField: async (id) => {
      await api.customFields.remove(id)
      set((s) => ({ customFields: s.customFields.filter((f) => f.id !== id), customValues: s.customValues.filter((v) => v.fieldId !== id) }))
    },

    // ── Saved lists ──
    addPersonList: async (input, id) => putPersonList(await api.personLists.create({ ...input, id })),
    updatePersonList: async (id, patch) => putPersonList(await api.personLists.update(id, patch)),
    removePersonList: (id) => {
      set((s) => ({ personLists: s.personLists.filter((l) => l.id !== id) }))
      sync(api.personLists.remove(id))
    },

    // ── Households ──
    addHousehold: async (input, id) => {
      const household = await api.households.create({ ...input, id })
      set((s) => ({ households: put(s.households, household) }))
    },
    renameHousehold: async (id, patch) => {
      replaceHousehold(await api.households.rename(id, patch))
    },
    removeHousehold: (id) => {
      set((s) => ({ households: s.households.filter((h) => h.id !== id) }))
      sync(api.households.remove(id))
    },
    addHouseholdMembers: async (id, members) => {
      replaceHousehold(await api.households.addMembers(id, members))
    },
    setHouseholdRole: (id, personId, role) => {
      set((s) => ({
        households: s.households.map((h) => (h.id === id ? { ...h, members: h.members.map((m) => (m.personId === personId ? { ...m, role } : m)) } : h)),
      }))
      sync(api.households.setRole(id, personId, role), replaceHousehold)
    },
    removeHouseholdMember: (id, personId) => {
      set((s) => ({ households: withoutHouseholdMember(s.households, personId) }))
      sync(api.households.removeMember(id, personId))
    },
  }
}
