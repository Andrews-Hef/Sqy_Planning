import type { Announcement } from '@rassemble/shared'
import { api, type AnnouncementInput } from '../lib/api'
import type { Changes } from '../lib/changes'
import { announcementInput } from '../modules/announcements/announcementUtils'
import { nullify, type Slice } from './slice'

export interface AnnouncementsActions {
  // Announcements: members propose and manage their pending requests; admins review
  /** Sends a request (pending), signed by the current user. */
  proposeAnnouncement: (input: AnnouncementInput, id: string) => Promise<void>
  /** Admin: creates an announcement already accepted. */
  addAnnouncement: (input: AnnouncementInput, id: string) => Promise<void>
  updateAnnouncement: (id: string, patch: Changes<AnnouncementInput>) => Promise<void>
  /** `read`: the announcement as the admin read it. The API refuses when it has changed since. */
  acceptAnnouncement: (read: Announcement) => void
  rejectAnnouncement: (read: Announcement, reason: string) => Promise<void>
  removeAnnouncement: (id: string) => void
}

/** `null` and not absent: a date added since then is a change too. */
const asRead = (a: Announcement) => nullify({ ...announcementInput(a), status: a.status, rejectionReason: a.rejectionReason })

export const announcementsActions: Slice<AnnouncementsActions> = ({ set, get, sync }) => {
  /** The store may have reloaded it already. */
  const putAnnouncement = (a: Announcement) => set((s) => ({ announcements: [...s.announcements.filter((x) => x.id !== a.id), a] }))
  const replaceAnnouncement = (a: Announcement) => {
    // An old one is only here while its page is open, and this change may have made it current again.
    if (!get().announcements.some((x) => x.id === a.id)) void get().load()
    else set((s) => ({ announcements: s.announcements.map((x) => (x.id === a.id ? a : x)) }))
  }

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
    acceptAnnouncement: (read) => {
      set((s) => ({ announcements: s.announcements.map((a) => (a.id === read.id ? { ...a, status: 'accepted', rejectionReason: undefined } : a)) }))
      sync(api.announcements.review(read.id, { status: 'accepted', previous: asRead(read) }), replaceAnnouncement)
    },
    rejectAnnouncement: async (read, reason) => {
      replaceAnnouncement(await api.announcements.review(read.id, { status: 'rejected', reason, previous: asRead(read) }))
    },
    removeAnnouncement: (id) => {
      // The page may have read it again before the server removed it.
      const discard = () => set((s) => ({ announcements: s.announcements.filter((a) => a.id !== id) }))
      discard()
      sync(api.announcements.remove(id), discard)
    },
  }
}
