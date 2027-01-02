import { describe, expect, it } from 'vitest'
import type { PrivateConversation } from '../generated/prisma/client'
import { columnsOf, isBlocked, joinPlaces, otherOf, pairOf, placeOf, toPrivateConversation, type ConversationRow } from '../private-messages/rules'

const conversation = (over: Partial<PrivateConversation> = {}): PrivateConversation => ({
  id: 'c', firstId: 'a', secondId: 'b', createdAt: new Date(0), firstRead: 0, secondRead: 0, firstBlocked: false, secondBlocked: false, firstNotified: false, secondNotified: false, ...over,
})

describe('messages privés : règles', () => {
  it('une paire n’a qu’un ordre, quel que soit qui écrit', () => {
    expect(pairOf('b', 'a')).toEqual({ firstId: 'a', secondId: 'b' })
    expect(pairOf('a', 'b')).toEqual(pairOf('b', 'a'))
    expect([otherOf(conversation(), 'a'), otherOf(conversation(), 'b')]).toEqual(['b', 'a'])
  })

  it('chacun ne lit et n’écrit que sa place dans la conversation', () => {
    const c = conversation({ firstRead: 3, secondBlocked: true, secondNotified: true })
    expect(placeOf(c, 'a')).toEqual({ read: 3, blocked: false, notified: false })
    expect(placeOf(c, 'b')).toEqual({ read: 0, blocked: true, notified: true })
    expect(columnsOf(c, 'a', { read: 4 })).toEqual({ firstRead: 4, firstBlocked: undefined, firstNotified: undefined })
    expect(columnsOf(c, 'b', { blocked: false })).toMatchObject({ secondBlocked: false })
    expect([isBlocked(c), isBlocked(conversation())]).toEqual([true, false])
  })

  it('deux conversations réunies : un blocage reste, et rien de non lu n’est perdu', () => {
    const free = { blocked: false, notified: false }
    expect(joinPlaces({ ...free, read: 8 }, { ...free, read: 5 })).toEqual({ ...free, read: 8 })
    expect(joinPlaces({ ...free, read: 8 }, { read: 2, unread: 4, blocked: true, notified: true })).toEqual({ read: 3, blocked: true, notified: true })
    expect(joinPlaces({ ...free, read: 8, unread: 9 }, { ...free, read: 2, unread: 4 }).read).toBe(3)
  })

  it('dit qu’on a bloqué, jamais qu’on est bloqué', () => {
    const row: ConversationRow = { ...conversation({ secondBlocked: true }), messageId: 'm', senderId: 'b', text: null, sentAt: new Date(0), reported: false, unread: 1, received: true }
    expect(toPrivateConversation(row, 'a', new Set())).toEqual({ id: 'c', personId: 'b', lastMessage: { id: 'm', mine: false, text: null, sentAt: '1970-01-01T00:00:00.000Z' }, unread: 1, blocked: false, canWrite: false })
    expect(toPrivateConversation(row, 'b', new Set())).toMatchObject({ personId: 'a', blocked: true, lastMessage: { mine: true } })
  })
})
