import type { PrivateConversation, PrivateMessage, PrivateReportReceipt } from '@rassemble/shared'
import { api } from '../lib/api'
import { ApiError } from '../lib/http'
import { put, type Slice } from './slice'
import type { State } from './state'

export interface PrivateMessagesActions {
  /** The Messages page is open. Returns the function to close it. */
  openPrivateMessages: () => () => void
  /** Shows the conversation with this person, or none. */
  showPrivateConversation: (personId?: string) => void
  /** Does nothing while the page is closed. */
  refreshPrivateMessages: () => Promise<void>
  /** Adds the messages before those shown. */
  readOlderPrivateMessages: (conversationId: string) => Promise<void>
  sendPrivateMessage: (personId: string, text: string, id: string) => Promise<void>
  /** Seen on this screen, up to this message. */
  markPrivateMessagesRead: (conversationId: string, upTo: string) => Promise<void>
  blockPrivateConversation: (conversation: PrivateConversation, blocked: boolean) => void
  deletePrivateMessage: (conversationId: string, messageId: string) => void
  reportPrivateMessage: (conversationId: string, messageId: string, reason: string) => Promise<PrivateReportReceipt>
  handlePrivateReport: (id: string) => Promise<void>
}

const total = (conversations: PrivateConversation[]) => conversations.reduce((sum, c) => sum + c.unread, 0)
/** While the Messages page is open, its list is fresher than the number of the last reload. Absent: no messages for this account. */
export const unreadPrivateMessages = ({ privateUnread, privatePage }: Pick<State, 'privateUnread' | 'privatePage'>) =>
  privateUnread !== undefined && privatePage?.conversations ? total(privatePage.conversations) : privateUnread
const byLastMessage = (a: PrivateConversation, b: PrivateConversation) => b.lastMessage.sentAt.localeCompare(a.lastMessage.sentAt)

/** Private messages only live in memory while their page is open. Never put them into bootstrap or localStorage. */
export const privateMessagesActions: Slice<PrivateMessagesActions> = ({ set, get, sync }) => {
  /** The latest read still in flight: an older answer is ignored. */
  let reading: symbol | undefined

  const change = (conversations: (list: PrivateConversation[]) => PrivateConversation[], messages = (list: PrivateMessage[]) => list) => {
    const page = get().privatePage
    if (!page?.conversations) return
    set({ privatePage: { ...page, conversations: conversations(page.conversations), thread: page.thread && { ...page.thread, messages: messages(page.thread.messages) } } })
  }
  /** What the API has just answered. A read already on its way may be older: it is asked again. */
  const adopt = (conversation: PrivateConversation, message?: PrivateMessage) => {
    const page = get().privatePage
    if (!page) return
    const shown = page.personId === conversation.personId
    change((list) => put(list, conversation).sort(byLastMessage), message && shown ? (list) => put(list, message) : undefined)
    if (reading || (shown && !page.thread)) void get().refreshPrivateMessages()
  }
  /** Refused because something changed: show it as it is now. */
  const answering = async <T>(request: Promise<T>): Promise<T> => {
    try {
      return await request
    } catch (err) {
      if (err instanceof ApiError) void get().refreshPrivateMessages()
      throw err
    }
  }

  return {
    openPrivateMessages: () => {
      set({ privatePage: {} })
      return () => {
        reading = undefined
        set((s) => ({ privatePage: undefined, privateUnread: unreadPrivateMessages(s) }))
      }
    },
    showPrivateConversation: (personId) => {
      set((s) => ({ privatePage: { conversations: s.privatePage?.conversations, personId } }))
      void get().refreshPrivateMessages()
    },
    refreshPrivateMessages: async () => {
      if (!get().privatePage) return
      const read = (reading = Symbol())
      try {
        const conversations = await api.privateMessages.list()
        const id = conversations.find((c) => c.personId === get().privatePage?.personId)?.id
        let thread = id ? await api.privateMessages.page(id) : undefined
        // As far back as the screen already goes.
        while (id && thread?.more && reading === read && thread.messages.length < (get().privatePage?.thread?.messages.length ?? 0)) {
          const older = await api.privateMessages.page(id, thread.messages[0].id)
          thread = { messages: [...older.messages, ...thread.messages], more: older.more }
        }
        if (reading !== read) return
        reading = undefined
        set((s) => ({ privatePage: { personId: s.privatePage?.personId, conversations, thread } }))
      } catch (err) {
        if (reading !== read) return
        reading = undefined
        const denied = err instanceof ApiError && [401, 403, 404].includes(err.status)
        // After a cut, what was read stays; it goes when the account may no longer read it.
        set((s) => ({ privatePage: { ...(denied ? { personId: s.privatePage?.personId } : s.privatePage), error: (err as Error).message } }))
      }
    },
    readOlderPrivateMessages: async (conversationId) => {
      const first = get().privatePage?.thread?.messages[0]
      if (!first) return
      const older = await answering(api.privateMessages.page(conversationId, first.id))
      const page = get().privatePage
      // Another conversation, or the same read again meanwhile.
      if (page?.thread?.messages[0]?.id !== first.id) return
      set({ privatePage: { ...page, thread: { messages: [...older.messages, ...page.thread.messages], more: older.more } } })
    },
    sendPrivateMessage: async (personId, text, id) => {
      const { conversation, message } = await answering(api.privateMessages.send({ id, personId, text }))
      adopt(conversation, message)
    },
    markPrivateMessagesRead: async (conversationId, upTo) => {
      // Nothing to say when it fails: the messages stay unread, and the next opening tries again.
      const conversation = await api.privateMessages.read(conversationId, upTo).catch(() => undefined)
      if (conversation) adopt(conversation)
    },
    blockPrivateConversation: (conversation, blocked) => {
      change((list) => put(list, { ...conversation, blocked, canWrite: false }))
      sync(api.privateMessages.block(conversation.id, blocked), (saved) => adopt(saved))
    },
    deletePrivateMessage: (conversationId, messageId) => {
      const erase = (m: PrivateMessage) => (m.id === messageId ? { ...m, text: null } : m)
      change((list) => list.map((c) => ({ ...c, lastMessage: erase(c.lastMessage) })), (list) => list.map(erase))
      sync(api.privateMessages.remove(conversationId, messageId), ({ conversation, message }) => adopt(conversation, message))
    },
    reportPrivateMessage: async (conversationId, messageId, reason) => {
      const receipt = await answering(api.privateMessages.report(conversationId, messageId, reason))
      change((list) => list, (list) => list.map((m) => (m.id === messageId ? { ...m, reported: true } : m)))
      return receipt
    },
    handlePrivateReport: async (id) => {
      await api.privateMessages.handle(id)
      void get().load()
    },
  }
}
