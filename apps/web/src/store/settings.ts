import type { Account, AccountLink, Organization, PublicPageSettings, Role } from '@rassemble/shared'
import { api, type AccessRoleInput } from '../lib/api'
import type { Changes } from '../lib/changes'
import { withoutAssignee } from '../modules/tasks/taskUtils'
import { put, uid, type Slice } from './slice'
import { useAuthStore } from './useAuthStore'
import { useViewAsStore } from './useViewAsStore'

/** Church information, public page and accounts. */
export interface SettingsActions {
  // Church information (admin)
  updateOrganization: (patch: Changes<Organization>) => Promise<void>
  /** What is public must match what the screen says. */
  updatePublicPage: (patch: Changes<PublicPageSettings>) => Promise<void>

  // Accounts (admin). Not optimistic: the server creates the one-time link.
  createAccount: (input: { personId: string; email: string; role: Role }) => Promise<AccountLink>
  updateAccount: (id: string, patch: { email?: string; role?: Role }) => Promise<void>
  /** Who sees the gifts. */
  setDonationsAccess: (id: string, seesDonations: boolean) => Promise<void>
  /** Who reads and writes the pastoral notes. */
  setPastoralAccess: (id: string, seesPastoral: boolean) => Promise<void>
  newAccountLink: (id: string) => Promise<AccountLink>
  removeAccount: (id: string) => Promise<void>
  /** Shows the app as this person sees it, read only. `name`: theirs, for the banner. */
  viewAs: (id: string, name: string) => Promise<void>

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
    viewAs: async (id, name) => useViewAsStore.getState().start(await api.accounts.viewAs(id), name),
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
