import type { PrivateConversation, PrivateMessage, PrivateMessagePage } from '@rassemble/shared'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../lib/api'
import { ApiError } from '../lib/http'
import { unreadPrivateMessages } from './privateMessages'
import { useAppStore } from './useAppStore'

const message = (n: number, over: Partial<PrivateMessage> = {}): PrivateMessage => ({ id: `m${n}`, mine: false, text: `Texte ${n}`, sentAt: `2027-01-03T08:${String(n).padStart(2, '0')}:00Z`, ...over })
const conversation = (over: Partial<PrivateConversation> = {}): PrivateConversation => ({ id: 'c1', personId: 'p2', lastMessage: message(9), unread: 2, blocked: false, canWrite: true, ...over })
const read = useAppStore.getState
const settled = () => new Promise((done) => setTimeout(done))

let close: (() => void) | undefined
const list = vi.spyOn(api.privateMessages, 'list')
const page = vi.spyOn(api.privateMessages, 'page')
beforeEach(() => {
  useAppStore.setState({ privateUnread: 2 })
  list.mockResolvedValue([conversation()])
  page.mockResolvedValue({ messages: [message(8), message(9)], more: true })
})
afterEach(() => {
  close?.()
  read().clear()
  vi.clearAllMocks()
})
const open = async (personId?: string) => {
  close = read().openPrivateMessages()
  read().showPrivateConversation(personId)
  await settled()
}

it('ne lit rien tant que la page est fermée, et oublie tout à la fermeture comme à la déconnexion', async () => {
  await read().refreshPrivateMessages()
  expect(list).not.toHaveBeenCalled()
  await open('p2')
  expect(read().privatePage?.thread?.messages).toHaveLength(2)
  close?.()
  expect(read().privatePage).toBeUndefined()
  await open('p2')
  read().clear()
  expect(read().privatePage).toBeUndefined()
})

it('une lecture finie après la fermeture, ou pour une autre conversation, est ignorée', async () => {
  let answer!: (list: PrivateConversation[]) => void
  list.mockReturnValueOnce(new Promise((done) => (answer = done)))
  close = read().openPrivateMessages()
  read().showPrivateConversation('p2')
  close()
  answer([conversation()])
  await settled()
  expect(read().privatePage).toBeUndefined()
})

it('le nombre de non lus suit la page ouverte, puis reste à jour une fois fermée', async () => {
  await open('p2')
  vi.spyOn(api.privateMessages, 'read').mockResolvedValue(conversation({ unread: 0 }))
  await read().markPrivateMessagesRead('c1', 'm9')
  expect(unreadPrivateMessages(read())).toBe(0)
  close?.()
  expect(read().privateUnread).toBe(0)
  // Nothing at all for an account without messages.
  expect(unreadPrivateMessages({ privateUnread: undefined, privatePage: { conversations: [conversation()] } })).toBeUndefined()
})

it('les anciens messages s’ajoutent au-dessus, et une actualisation les relit aussi', async () => {
  const pages: Record<string, PrivateMessagePage> = { m8: { messages: [message(6), message(7)], more: false } }
  page.mockImplementation(async (_, before) => (before ? pages[before] : { messages: [message(8), message(9)], more: true }))
  await open('p2')
  await read().readOlderPrivateMessages('c1')
  const ids = () => read().privatePage?.thread?.messages.map((m) => m.id)
  expect(ids()).toEqual(['m6', 'm7', 'm8', 'm9'])
  await read().refreshPrivateMessages()
  expect(ids()).toEqual(['m6', 'm7', 'm8', 'm9'])
  expect(read().privatePage?.thread?.more).toBe(false)
})

it('envoyer : rien avant l’accord de l’API, et un refus relit ce qui a changé', async () => {
  await open('p2')
  const send = vi.spyOn(api.privateMessages, 'send')
  send.mockRejectedValueOnce(new ApiError('Vous ne pouvez pas écrire à cette personne.', 403))
  list.mockResolvedValue([conversation({ canWrite: false })])
  await expect(read().sendPrivateMessage('p2', 'Bonjour', 'm10')).rejects.toThrow('Vous ne pouvez pas écrire')
  await settled()
  expect(read().privatePage?.conversations?.[0].canWrite).toBe(false)

  send.mockResolvedValueOnce({ conversation: conversation({ lastMessage: message(10, { mine: true }) }), message: message(10, { mine: true }) })
  await read().sendPrivateMessage('p2', 'Texte 10', 'm10')
  expect(read().privatePage?.thread?.messages.at(-1)).toMatchObject({ id: 'm10', mine: true })
})

it('supprimer efface tout de suite le texte ; refusé, il est relu', async () => {
  await open('p2')
  vi.spyOn(read(), 'load').mockResolvedValue(undefined)
  let refuse!: (err: Error) => void
  vi.spyOn(api.privateMessages, 'remove').mockReturnValue(new Promise((_, no) => (refuse = no)))
  read().deletePrivateMessage('c1', 'm9')
  expect(read().privatePage?.thread?.messages.at(-1)?.text).toBeNull()
  expect(read().privatePage?.conversations?.[0].lastMessage.text).toBeNull()
  refuse(new ApiError('Message introuvable.', 404))
  await settled()
  expect(read().error).toBe('Message introuvable.')
})

it('une panne garde ce qui est lu, un accès retiré l’efface', async () => {
  await open('p2')
  list.mockRejectedValueOnce(new Error('Hors ligne'))
  await read().refreshPrivateMessages()
  expect(read().privatePage).toMatchObject({ error: 'Hors ligne', conversations: [{ id: 'c1' }] })
  list.mockRejectedValueOnce(new ApiError('Vous ne pouvez pas écrire à cette personne.', 403))
  await read().refreshPrivateMessages()
  expect(read().privatePage?.conversations).toBeUndefined()
})
