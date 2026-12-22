import type { AccountLink, Organization, PublicPageSettings, Role } from '@rassemble/shared'
import { api } from '../lib/api'
import type { Changes } from '../lib/changes'
import { withoutAssignee } from '../modules/tasks/taskUtils'
import { put, type Slice } from './slice'

/** Church information, public page and accounts. */
export interface SettingsActions {
  // Church information (admin)
  updateOrganization: (patch: Partial<Organization>) => Promise<void>
  /** What is public must match what the screen says. */
  updatePublicPage: (patch: Changes<PublicPageSettings>) => Promise<void>

  // Accounts (admin). Not optimistic: the server creates the one-time link.
  createAccount: (input: { personId: string; email: string; role: Role }) => Promise<AccountLink>
  updateAccount: (id: string, patch: { email?: string; role?: Role }) => Promise<void>
  newAccountLink: (id: string) => Promise<AccountLink>
  removeAccount: (id: string) => Promise<void>
}

export const settingsActions: Slice<SettingsActions> = ({ set }) => ({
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
  newAccountLink: async (id) => {
    const { account, link } = await api.accounts.newLink(id)
    set((s) => ({ accounts: s.accounts.map((a) => (a.id === id ? account : a)) }))
    return link
  },
  removeAccount: async (id) => {
    await api.accounts.remove(id)
    set((s) => ({ accounts: s.accounts.filter((a) => a.id !== id), tasks: withoutAssignee(s.tasks, id), pathwayFollowUps: withoutAssignee(s.pathwayFollowUps, id) }))
  },
})
