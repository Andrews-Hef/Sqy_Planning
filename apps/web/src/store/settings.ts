import type { Account, AccountLink, ChoiceList, ListChoice, Organization, PublicPageSettings, Role } from '@rassemble/shared'
import { api, type AccessRoleInput, type ListChoiceInput } from '../lib/api'
import type { Changes } from '../lib/changes'
import { withoutAssignee } from '../modules/tasks/taskUtils'
import { put, uid, type Slice } from './slice'
import { useAuthStore } from './useAuthStore'

/** Church information, public page and accounts. */
export interface SettingsActions {
  // Church information (admin)
  updateOrganization: (patch: Changes<Organization>) => Promise<void>
  /** What is public must match what the screen says. */
  updatePublicPage: (patch: Changes<PublicPageSettings>) => Promise<void>

  // Dropdown lists (admin)
  addListChoice: (list: ChoiceList, input: ListChoiceInput, id: string) => Promise<void>
  updateListChoice: (list: ChoiceList, id: string, patch: Changes<ListChoiceInput>) => Promise<void>
  moveListChoice: (list: ChoiceList, id: string, direction: -1 | 1) => Promise<void>
  /** What uses it takes the replacement: everything is read again. */
  removeListChoice: (list: ChoiceList, id: string, replacement?: string, confirmedLoss?: number) => Promise<void>

  // Accounts (admin). Not optimistic: the server creates the one-time link.
  createAccount: (input: { personId: string; email: string; role: Role }) => Promise<AccountLink>
  updateAccount: (id: string, patch: { email?: string; role?: Role }) => Promise<void>
  /** Who sees the gifts. */
  setDonationsAccess: (id: string, seesDonations: boolean) => Promise<void>
  /** Who reads and writes the pastoral notes. */
  setPastoralAccess: (id: string, seesPastoral: boolean) => Promise<void>
  newAccountLink: (id: string) => Promise<AccountLink>
  removeAccount: (id: string) => Promise<void>

  // Delegated access (super-admin only).
  addAccessRole: (input: AccessRoleInput, id?: string) => Promise<void>
  updateAccessRole: (id: string, patch: Changes<AccessRoleInput>) => Promise<void>
  removeAccessRole: (id: string) => Promise<void>
  setAccountAccessRoles: (id: string, accessRoleIds: string[], previous: string[]) => Promise<void>
}

export const settingsActions: Slice<SettingsActions> = ({ get, set }) => {
  const putRight = async (account: Account) => {
    set((s) => ({ accounts: s.accounts.map((a) => (a.id === account.id ? account : a)) }))
    // One's own rights: this screen is not told of its own changes.
    if (account.id === useAuthStore.getState().session?.user.id) await get().load()
  }

  const putChoice = (list: ChoiceList, choice: ListChoice) => set((s) => ({ [list]: put(s[list], choice) }))

  return {
    // ── Church information ──
    updateOrganization: async (patch) => {
      const organization = await api.organization.update(patch)
      set({ organization })
    },
    updatePublicPage: async (patch) => {
      const publicPage = await api.publicPage.update(patch)
      set({ publicPage })
    },

    // ── Dropdown lists ──
    addListChoice: async (list, input, id) => putChoice(list, await api.listChoices.create(list, { ...input, id })),
    updateListChoice: async (list, id, patch) => putChoice(list, await api.listChoices.update(list, id, patch)),
    moveListChoice: async (list, id, direction) => {
      const shown = get()[list]
      const choices = await api.listChoices.move(list, id, direction, shown[shown.findIndex((c) => c.id === id) + direction]?.id)
      set({ [list]: choices })
    },
    removeListChoice: async (list, id, replacement, confirmedLoss) => {
      await api.listChoices.remove(list, id, replacement, confirmedLoss)
      await get().load()
    },

    // ── Accounts ──
    createAccount: async (input) => {
      const { account, link } = await api.accounts.create(input)
      set((s) => ({ accounts: put(s.accounts, account) }))
      return link
    },
    updateAccount: async (id, patch) => {
      const account = await api.accounts.update(id, patch)
      set((s) => ({ accounts: s.accounts.map((a) => (a.id === id ? account : a)), ...(account.role !== 'admin' && { tasks: withoutAssignee(s.tasks, id), pathwayFollowUps: withoutAssignee(s.pathwayFollowUps, id) }) }))
    },
    setDonationsAccess: async (id, seesDonations) => putRight(await api.accounts.setDonationsAccess(id, seesDonations)),
    setPastoralAccess: async (id, seesPastoral) => putRight(await api.accounts.setPastoralAccess(id, seesPastoral)),
    newAccountLink: async (id) => {
      const { account, link } = await api.accounts.newLink(id)
      set((s) => ({ accounts: s.accounts.map((a) => (a.id === id ? account : a)) }))
      return link
    },
    removeAccount: async (id) => {
      await api.accounts.remove(id)
      set((s) => ({ accounts: s.accounts.filter((a) => a.id !== id), tasks: withoutAssignee(s.tasks, id), pathwayFollowUps: withoutAssignee(s.pathwayFollowUps, id) }))
    },
    addAccessRole: async (input, id = uid()) => {
      const role = await api.accessRoles.create({ ...input, id })
      set((s) => ({ accessRoles: put(s.accessRoles, role) }))
    },
    updateAccessRole: async (id, patch) => {
      const role = await api.accessRoles.update(id, patch)
      set((s) => ({ accessRoles: put(s.accessRoles, role) }))
    },
    removeAccessRole: async (id) => {
      await api.accessRoles.remove(id)
      set((s) => ({ accessRoles: s.accessRoles.filter((role) => role.id !== id) }))
    },
    setAccountAccessRoles: async (id, accessRoleIds, previous) => {
      const account = await api.accounts.setAccessRoles(id, accessRoleIds, previous)
      set((s) => ({ accounts: s.accounts.map((a) => (a.id === id ? account : a)) }))
    },
  }
}
