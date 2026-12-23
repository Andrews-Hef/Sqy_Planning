import type { Announcement } from '@rassemble/shared'
import { api, type AnnouncementInput } from '../lib/api'
import type { Changes } from '../lib/changes'
import { nullify, type Slice } from './slice'

export interface AnnouncementsActions {
  // Announcements: members propose and manage their pending requests; admins review
  /** Sends a request (pending), signed by the current user. */
  proposeAnnouncement: (input: AnnouncementInput, id: string) => Promise<void>
  /** Admin: creates an announcement already accepted. */
  addAnnouncement: (input: AnnouncementInput, id: string) => Promise<void>
  updateAnnouncement: (id: string, patch: Changes<AnnouncementInput>) => Promise<void>
  acceptAnnouncement: (id: string) => void
  rejectAnnouncement: (id: string, reason: string) => Promise<void>
  removeAnnouncement: (id: string) => void
}

export const announcementsActions: Slice<AnnouncementsActions> = ({ set, sync }) => {
  /** The store may have reloaded it already. */
  const putAnnouncement = (a: Announcement) => set((s) => ({ announcements: [...s.announcements.filter((x) => x.id !== a.id), a] }))
  const replaceAnnouncement = (a: Announcement) => set((s) => ({ announcements: s.announcements.map((x) => (x.id === a.id ? a : x)) }))

  return {
    // ── Announcements ──
    proposeAnnouncement: async (input, id) => {
      putAnnouncement(await api.announcements.create({ ...input, id }))
    },
    addAnnouncement: async (input, id) => {
      putAnnouncement(await api.announcements.create({ ...input, id, accept: true }))
    },
    updateAnnouncement: async (id, patch) => {
      replaceAnnouncement(await api.announcements.update(id, nullify(patch)))
    },
    acceptAnnouncement: (id) => {
      set((s) => ({ announcements: s.announcements.map((a) => (a.id === id ? { ...a, status: 'accepted', rejectionReason: undefined } : a)) }))
      sync(api.announcements.review(id, { status: 'accepted' }), replaceAnnouncement)
    },
    rejectAnnouncement: async (id, reason) => {
      replaceAnnouncement(await api.announcements.review(id, { status: 'rejected', reason }))
    },
    removeAnnouncement: (id) => {
      set((s) => ({ announcements: s.announcements.filter((a) => a.id !== id) }))
      sync(api.announcements.remove(id))
    },
  }
}
