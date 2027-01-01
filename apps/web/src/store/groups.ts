import type { Group, GroupJoinRequest, GroupLink, GroupMeeting, MeetingAnswer, StoredFile } from '@rassemble/shared'
import { api, type FileOwner, type GroupLinkInput, type MeetingInput, type NewMeetingInput } from '../lib/api'
import type { Changes } from '../lib/changes'
import { withMessageCount, withoutSettledRequests } from '../modules/groups/groupUtils'
import { withAnswer } from '../modules/groups/meetingUtils'
import { nullify, put, type Slice } from './slice'

/** Groups, their meetings, links and files, and the files of the songs. */
export interface GroupsActions {
  // Groups
  /** Returns its id. */
  addGroup: (input: Omit<Group, 'id' | 'memberIds'>, id: string) => Promise<string>
  updateGroup: (id: string, patch: Changes<Omit<Group, 'id' | 'memberIds'>>) => Promise<void>
  removeGroup: (id: string) => void
  addGroupMembers: (groupId: string, personIds: string[]) => void
  /** The current user joins an open group. */
  joinGroup: (groupId: string) => void
  removeGroupMember: (groupId: string, personId: string) => void
  sendGroupMessage: (groupId: string, text: string, id: string) => Promise<void>
  /** The current user asks to join; replaces an earlier refusal. */
  requestToJoin: (groupId: string, message: string, id: string) => Promise<void>
  /** The author takes back their request. */
  withdrawJoinRequest: (request: GroupJoinRequest) => void
  /** The group's leader or an admin answers; accepting adds the person. */
  reviewJoinRequest: (request: GroupJoinRequest, status: 'accepted' | 'rejected') => void

  // Group meetings: the group's leader and admins manage them, each member answers for themself
  /** Not optimistic: the server computes the dates of the series. */
  addGroupMeetings: (groupId: string, input: NewMeetingInput, id: string) => Promise<void>
  /** Not optimistic: the server checks the new time. */
  updateGroupMeeting: (meeting: GroupMeeting, patch: Changes<MeetingInput>) => Promise<void>
  cancelGroupMeeting: (meeting: GroupMeeting, cancelled: boolean) => void
  removeGroupMeeting: (meeting: GroupMeeting) => void
  answerGroupMeeting: (meeting: GroupMeeting, answer: MeetingAnswer) => void

  // Links of a group, managed by its leader and admins
  /** Not optimistic: the server checks the address and the number of links. */
  addGroupLink: (groupId: string, input: GroupLinkInput, id: string) => Promise<void>
  updateGroupLink: (link: GroupLink, input: Changes<GroupLinkInput>) => Promise<void>
  removeGroupLink: (link: GroupLink) => void

  // Files of a group or of a song
  addFile: (owner: FileOwner, file: File, id: string) => Promise<void>
  removeFile: (file: StoredFile) => void
}

export const groupsActions: Slice<GroupsActions> = ({ set, get, sync }) => {
  const replaceGroup = (group: Group) =>
    set((s) => ({ groups: s.groups.map((g) => (g.id === group.id ? group : g)), groupRequests: withoutSettledRequests(s.groupRequests, group) }))
  const dropRequest = (id: string) => set((s) => ({ groupRequests: s.groupRequests.filter((r) => r.id !== id) }))
  const replaceMeeting = (m: GroupMeeting) => set((s) => ({ groupMeetings: s.groupMeetings.map((x) => (x.id === m.id ? m : x)) }))

  return {
    // ── Groups ──
    addGroup: async (input, id) => {
      const group = await api.groups.create({ ...input, id })
      set((s) => ({ groups: put(s.groups, group) }))
      return group.id
    },
    updateGroup: async (id, patch) => {
      replaceGroup(await api.groups.update(id, nullify(patch)))
    },
    removeGroup: (id) => {
      set((s) => ({
        groups: s.groups.filter((g) => g.id !== id),
        groupMessages: s.groupMessages.filter((m) => m.groupId !== id),
        groupMeetings: s.groupMeetings.filter((m) => m.groupId !== id),
        groupLinks: s.groupLinks.filter((l) => l.groupId !== id),
        files: s.files.filter((f) => f.groupId !== id),
        groupRequests: s.groupRequests.filter((r) => r.groupId !== id),
      }))
      sync(api.groups.remove(id))
    },
    addGroupMembers: (groupId, personIds) => {
      set((s) => ({ groups: s.groups.map((g) => (g.id === groupId ? { ...g, memberIds: [...new Set([...g.memberIds, ...personIds])] } : g)) }))
      sync(api.groups.addMembers(groupId, personIds), replaceGroup)
    },
    joinGroup: (groupId) => {
      const me = get().currentUserId
      set((s) => ({ groups: s.groups.map((g) => (g.id === groupId ? { ...g, memberIds: [...new Set([...g.memberIds, me])] } : g)) }))
      // Joining reveals the group's chat: reload to get its preview.
      sync(api.groups.join(groupId), () => void get().load())
    },
    removeGroupMember: (groupId, personId) => {
      set((s) => ({
        ...(personId === s.currentUserId && s.history[`groups/${groupId}`] !== 'ready' && {
          groupMessages: s.groupMessages.filter((m) => m.groupId !== groupId),
        }),
        groups: s.groups.map((g) =>
          g.id === groupId ? { ...g, memberIds: g.memberIds.filter((m) => m !== personId), leaderId: g.leaderId === personId ? undefined : g.leaderId } : g,
        ),
      }))
      // Their answers to upcoming meetings are removed too: reload to get the new totals.
      sync(api.groups.removeMember(groupId, personId), () => void get().load())
    },
    sendGroupMessage: async (groupId, text, id) => {
      const before = get()
      const message = await api.groups.send(groupId, { id, text })
      const current = get()
      const group = current.groups.find((g) => g.id === groupId)
      // A late confirmation must not restore a discussion after leaving or switching accounts.
      if (!group || current.currentUserId !== before.currentUserId) return
      const adminChat = current.history[`groups/${groupId}`] === 'ready'
      const member = group.memberIds.includes(current.currentUserId)
      if (!member && !adminChat) {
        if (current.accounts.length) void get().load()
        return
      }
      const groupMessages = put(current.groupMessages, message)
      // The full discussion is authoritative. A preview alone cannot say whether a refresh counted this send.
      if (adminChat || (current.accounts.length && current.history[`messages/${groupId}`] === 'ready')) {
        const messages = groupMessages.filter((m) => m.groupId === groupId).length
        set({ groupMessages, messageCounts: withMessageCount(current.messageCounts, groupId, messages) })
      } else {
        set({ groupMessages })
        if (current.accounts.length) void get().load()
      }
    },
    requestToJoin: async (groupId, message, id) => {
      const request = await api.groups.requestJoin(groupId, { id, message })
      set((s) => ({ groupRequests: [...s.groupRequests.filter((r) => !(r.groupId === groupId && r.personId === request.personId)), request] }))
    },
    withdrawJoinRequest: (request) => {
      dropRequest(request.id)
      sync(api.groups.withdrawRequest(request.groupId, request.id))
    },
    reviewJoinRequest: (request, status) => {
      dropRequest(request.id)
      sync(api.groups.reviewRequest(request.groupId, request.id, status), replaceGroup)
    },

    // ── Group meetings ──
    addGroupMeetings: async (groupId, input, id) => {
      const created = await api.groups.addMeetings(groupId, { ...input, id })
      set((s) => ({ groupMeetings: [...s.groupMeetings.filter((m) => !created.some((c) => c.id === m.id)), ...created] }))
    },
    updateGroupMeeting: async (meeting, patch) => {
      replaceMeeting(await api.groups.updateMeeting(meeting.groupId, meeting.id, patch))
    },
    cancelGroupMeeting: (meeting, cancelled) => {
      replaceMeeting({ ...meeting, cancelled })
      sync(api.groups.updateMeeting(meeting.groupId, meeting.id, { cancelled }), replaceMeeting)
    },
    removeGroupMeeting: (meeting) => {
      set((s) => ({ groupMeetings: s.groupMeetings.filter((m) => m.id !== meeting.id) }))
      sync(api.groups.removeMeeting(meeting.groupId, meeting.id))
    },
    answerGroupMeeting: (meeting, answer) => {
      replaceMeeting(withAnswer(meeting, get().currentUserId, answer))
      sync(api.groups.answerMeeting(meeting.groupId, meeting.id, answer), replaceMeeting)
    },

    // ── Group links ──
    addGroupLink: async (groupId, input, id) => {
      const created = await api.groups.addLink(groupId, { ...input, id })
      set((s) => ({ groupLinks: [...s.groupLinks.filter((l) => l.id !== created.id), created] }))
    },
    updateGroupLink: async (link, input) => {
      const saved = await api.groups.updateLink(link.groupId, link.id, input)
      set((s) => ({ groupLinks: s.groupLinks.map((l) => (l.id === saved.id ? saved : l)) }))
    },
    removeGroupLink: (link) => {
      set((s) => ({ groupLinks: s.groupLinks.filter((l) => l.id !== link.id) }))
      sync(api.groups.removeLink(link.groupId, link.id))
    },

    // ── Files ──
    addFile: async (owner, file, id) => {
      const created = await api.files.add(owner, file, id)
      set((s) => ({ files: put(s.files, created) }))
    },
    removeFile: (file) => {
      set((s) => ({ files: s.files.filter((f) => f.id !== file.id) }))
      sync(api.files.remove(file))
    },
  }
}
