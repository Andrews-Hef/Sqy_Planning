/**
 * Messages privés, par les vraies routes : qui écrit, qui lit, blocage, signalement, non lus, fusion et export.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run private-messages.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { BootstrapData, MergePreview, PrivateConversation, PrivateMessagePage, PrivateMessageReport, PrivateReportReceipt, SentPrivateMessage, ViewAsSession } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as push from '../reminders/push'
import { NEW_PER_DAY, PAGE, REFUSAL } from '../private-messages/rules'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const REFUSED = { status: 403, data: { message: REFUSAL } }
const MISSING = { status: 404 }
const CHILD = new Date(Date.now() - 10 * 365 * 24 * 3600_000)
const KEYS = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }
const CHOICES = Object.fromEntries([...['firstName', 'lastName', 'gender', 'birthdate', 'email', 'phone', 'address', 'city', 'status', 'joinedAt'].map((f) => [f, 'kept']), ['tags', 'both'], ['notes', 'both']])

interface Someone {
  id: string
  token: string
}

describe.skipIf(!url)('messages privés, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  const groups: string[] = []
  const ids: string[] = []
  const woken: [endpoint: string, kind: string][] = []

  const someone = async (role: 'admin' | 'member' = 'member'): Promise<Someone> => {
    const id = await api.newPerson()
    return { id, token: await api.signIn(id, role) }
  }
  /** A group of these people; returns its id. */
  const together = async (...people: Someone[]) => {
    const { id } = await api.prisma.group.create({ data: { name: RUN, category: 'maison', members: { create: people.map((p) => ({ personId: p.id })) } } })
    groups.push(id)
    return id
  }
  const pair = async () => {
    const [a, b] = [await someone(), await someone()]
    return { a, b, group: await together(a, b) }
  }
  const send = (from: Someone, to: Someone, text = 'Bonjour', id: string = randomUUID()) => {
    ids.push(id)
    return api.callAs<SentPrivateMessage>(from.token, 'POST', '/private-messages', { id, personId: to.id, text })
  }
  const sent = async (from: Someone, to: Someone, text?: string) => {
    const res = await send(from, to, text)
    expect(res.status, res.text).toBe(201)
    return res.data
  }
  const list = async (who: Someone) => (await api.callAs<PrivateConversation[]>(who.token, 'GET', '/private-messages')).data
  const page = (who: Someone, id: string, before?: string) => api.callAs<PrivateMessagePage>(who.token, 'GET', `/private-messages/${id}${before ? `?before=${before}` : ''}`)
  const contacts = async (who: Someone) => (await api.callAs<string[]>(who.token, 'GET', '/private-messages/contacts')).data
  const unread = async (who: Someone) => (await api.callAs<BootstrapData>(who.token, 'GET', '/bootstrap')).data.privateUnread
  const read = (who: Someone, id: string, upTo: string) => api.callAs<PrivateConversation>(who.token, 'POST', `/private-messages/${id}/read`, { upTo })
  const block = (who: Someone, id: string, blocked = true) => api.callAs<PrivateConversation>(who.token, 'PUT', `/private-messages/${id}/block`, { blocked })
  const report = (who: Someone, id: string, messageId: string, reason = '') => api.callAs<PrivateReportReceipt>(who.token, 'POST', `/private-messages/${id}/messages/${messageId}/report`, { reason })
  const reports = async (who: Someone) => (await api.callAs<PrivateMessageReport[]>(who.token, 'GET', '/private-messages/reports')).data
  const enlist = (who: Someone, listed = true) => api.callAs(who.token, 'PUT', '/directory/me', { listed, showPhone: false, showEmail: false, showCity: false, showBirthday: false })
  const born = (who: Someone, birthdate: Date | null) => api.prisma.person.update({ where: { id: who.id }, data: { birthdate } })
  const merge = (actor: Someone, kept: Someone, absorbed: Someone) => api.callAs(actor.token, 'POST', `/people/${kept.id}/merge`, { absorbedId: absorbed.id, choices: CHOICES })
  const withoutAccount = (who: Someone) => api.prisma.user.delete({ where: { personId: who.id } })

  beforeAll(async () => {
    vi.stubEnv('PUSH_PRIVATE_KEY', '1f'.repeat(32))
    vi.stubEnv('PUSH_CONTACT', 'https://exemple.fr')
    vi.spyOn(push, 'wake').mockImplementation(async (_keys, to, kind) => {
      woken.push([to.endpoint, kind])
      return 'sent'
    })
    api = await startApi(url!, RUN)
  })
  afterAll(async () => {
    await api.prisma.group.deleteMany({ where: { id: { in: groups } } })
    // Some of their authors have no account left: stop() would miss them.
    await api.prisma.creation.deleteMany({ where: { id: { in: ids } } })
    await api.stop()
    vi.restoreAllMocks()
  })

  describe('qui peut écrire', () => {
    it('un groupe en commun suffit, puis répondre reste possible après l’avoir quitté', async () => {
      const { a, b, group } = await pair()
      expect(await contacts(a)).toContain(b.id)
      const { conversation, message } = await sent(a, b, '  Bonjour  ')
      expect(message).toMatchObject({ mine: true, text: 'Bonjour' })
      expect(conversation).toMatchObject({ personId: b.id, unread: 0, blocked: false, canWrite: true })

      await api.prisma.groupMember.deleteMany({ where: { groupId: group, personId: a.id } })
      // Nobody answered: whoever started it can no longer go on. Whoever received it can answer, which opens it again.
      expect(await send(a, b)).toMatchObject(REFUSED)
      expect((await list(a))[0].canWrite).toBe(false)
      await sent(b, a, 'Merci')
      await sent(a, b)
      expect((await list(a))[0].canWrite).toBe(true)
    })

    it('sans groupe commun : seulement une personne de l’annuaire, tant qu’elle y est', async () => {
      const [a, b] = [await someone(), await someone()]
      expect(await send(a, b)).toMatchObject(REFUSED)
      await enlist(b)
      expect(await contacts(a)).toContain(b.id)
      await sent(a, b)
      await enlist(b, false)
      expect(await contacts(a)).not.toContain(b.id)
      expect(await send(a, b)).toMatchObject(REFUSED)
    })

    it('un mineur n’écrit pas, ne lit rien et ne reçoit rien ; le refus est le même que pour tous', async () => {
      const { a, b } = await pair()
      const { conversation } = await sent(a, b)
      await born(b, CHILD)
      for (const [method, path, body] of [['GET', '', undefined], ['GET', '/contacts', undefined], ['GET', `/${conversation.id}`, undefined], ['POST', `/${conversation.id}/read`, { upTo: 'x' }], ['PUT', `/${conversation.id}/block`, { blocked: true }]] as const)
        expect(await api.callAs(b.token, method, `/private-messages${path}`, body), path).toMatchObject(REFUSED)
      expect(await unread(b)).toBeUndefined()
      const answers = [await send(b, a), await send(a, b), await send(a, { id: randomUUID(), token: '' }), await send(a, a)]
      for (const answer of answers) expect(answer).toMatchObject(REFUSED)
      expect(new Set(answers.map((x) => x.text)).size).toBe(1)
      expect(await contacts(a)).not.toContain(b.id)
      // What was written stays with the adult.
      expect((await page(a, conversation.id)).data.messages).toHaveLength(1)
      await born(b, null)
      await sent(b, a)
    })

    it('compte retiré : l’autre relit, sans pouvoir écrire ; fiche supprimée : tout est effacé', async () => {
      const { a, b } = await pair()
      const { conversation } = await sent(a, b)
      await sent(b, a)
      await withoutAccount(b)
      expect(await send(a, b)).toMatchObject(REFUSED)
      expect((await list(a))[0]).toMatchObject({ personId: b.id, canWrite: false })
      expect((await page(a, conversation.id)).data.messages).toHaveLength(2)
      expect((await api.call('admin', 'DELETE', `/people/${b.id}`)).status).toBe(204)
      expect(await list(a)).toEqual([])
      expect(await api.prisma.privateMessage.count({ where: { conversationId: conversation.id } })).toBe(0)
    })

    it('le nombre de nouvelles conversations par jour est limité, pas les réponses', async () => {
      const a = await someone()
      const others = await Promise.all(Array.from({ length: NEW_PER_DAY + 1 }, () => someone()))
      await together(a, ...others)
      const answers = await Promise.all(others.map((b) => send(a, b)))
      expect(answers.filter((x) => x.status === 201)).toHaveLength(NEW_PER_DAY)
      expect(answers.find((x) => x.status !== 201)).toMatchObject({ status: 409, text: expect.stringContaining('24 heures') })
      const late = others[answers.findIndex((x) => x.status !== 201)]
      await sent(a, others.find((b) => b !== late)!)
      // Started by the other person: it does not count.
      await sent(late, a)
      await sent(a, late)
    })

    it('les envois en masse sont freinés, compte par compte', async () => {
      const { a, b } = await pair()
      const answers = await Promise.all(Array.from({ length: 21 }, () => send(a, b)))
      expect(answers.filter((x) => x.status === 429)).toMatchObject([{ text: expect.stringContaining('Réessayez dans une minute') }])
      await sent(b, a)
    })
  })

  describe('en même temps', () => {
    it('deux premiers messages croisés ne font qu’une conversation', async () => {
      for (let round = 0; round < 5; round++) {
        const { a, b } = await pair()
        const answers = await Promise.all([send(a, b, '1'), send(b, a, '2'), send(a, b, '3')])
        expect(answers.map((x) => x.status)).toEqual([201, 201, 201])
        expect(new Set(answers.map((x) => x.data.conversation.id)).size).toBe(1)
        expect((await page(a, answers[0].data.conversation.id)).data.messages).toHaveLength(3)
      }
    })

    it('la base refuse une paire mal rangée, ou une personne avec elle-même', async () => {
      const [x, y] = [await api.newPerson(), await api.newPerson()].sort()
      await expect(api.prisma.privateConversation.create({ data: { firstId: y, secondId: x } })).rejects.toThrow()
      await expect(api.prisma.privateConversation.create({ data: { firstId: x, secondId: x } })).rejects.toThrow()
    })

    it('un blocage simultané : rien n’arrive après lui', async () => {
      for (let round = 0; round < 5; round++) {
        const { a, b } = await pair()
        const { conversation } = await sent(a, b)
        const [blocked, ...answers] = await Promise.all([block(b, conversation.id), ...[1, 2, 3].map(() => send(a, b))])
        expect(blocked.status).toBe(200)
        expect(answers.every((x) => x.status === 201 || x.status === 403)).toBe(true)
        expect((await page(b, conversation.id)).data.messages).toHaveLength(1 + answers.filter((x) => x.status === 201).length)
        expect(await send(a, b)).toMatchObject(REFUSED)
      }
    })

    it('renvoyé après une coupure : un seul message, sans trace du texte ni du destinataire', async () => {
      const { a, b } = await pair()
      const id = randomUUID()
      const first = await send(a, b, 'Un texte', id)
      expect(await send(a, b, 'Un texte', id)).toEqual(first)
      expect(await send(a, b, 'Un autre', id)).toMatchObject({ status: 409, text: expect.stringContaining('sans vos derniers changements') })
      // The id kept for two days would be the same for any text.
      const other = await sent(a, b, 'Encore un autre')
      const kept = await api.prisma.creation.findMany({ where: { id: { in: [id, other.message.id] } } })
      expect(new Set(kept.map((c) => c.contentHash)).size).toBe(1)
      await api.callAs(a.token, 'DELETE', `/private-messages/${first.data.conversation.id}/messages/${id}`)
      expect((await send(a, b, 'Un texte', id)).data.message).toMatchObject({ id, text: null })
      expect(await send(b, a, 'Un texte', id)).toMatchObject({ status: 409, data: { message: 'Cet élément existe déjà.' } })
    })
  })

  describe('qui peut lire', () => {
    it('ni un tiers, ni un super-administrateur, ni « Voir comme »', async () => {
      const { a, b } = await pair()
      const { conversation, message } = await sent(a, b, `secret ${RUN}`)
      const outsiders = [await someone(), await someone('admin')]
      await together(...outsiders, a)
      for (const who of outsiders) {
        const path = `/private-messages/${conversation.id}`
        for (const [method, rest, body] of [['GET', '', undefined], ['POST', '/read', { upTo: message.id }], ['PUT', '/block', { blocked: true }], ['DELETE', `/messages/${message.id}`, undefined], ['POST', `/messages/${message.id}/report`, {}]] as const)
          expect(await api.callAs(who.token, method, path + rest, body), `${method} ${rest}`).toMatchObject(MISSING)
        for (const address of ['/bootstrap', '/private-messages', '/private-messages/reports', '/journal', `/people/${a.id}/data`, `/history/people/${a.id}`]) expect((await api.callAs(who.token, 'GET', address)).text, address).not.toContain(`secret ${RUN}`)
      }

      const { id } = await api.prisma.user.findUniqueOrThrow({ where: { personId: b.id } })
      const { data } = await api.call<ViewAsSession>('admin', 'POST', `/accounts/${id}/view-as`)
      const through: Someone = { id: b.id, token: data.accessToken }
      expect(await unread(b)).toBe(1)
      expect(await unread(through)).toBeUndefined()
      for (const path of ['', '/contacts', `/${conversation.id}`]) expect((await api.callAs(through.token, 'GET', `/private-messages${path}`)).status, path).toBe(403)
      expect((await send(through, a)).status).toBe(403)
    })

    it('rien au journal, et l’export d’un administrateur donne seulement un nombre', async () => {
      const { a, b } = await pair()
      const before = await api.prisma.journalEntry.count({ where: { type: { contains: 'rivate' } } })
      const { conversation, message } = await sent(a, b, `secret ${RUN}`)
      await sent(b, a, 'réponse')
      await read(b, conversation.id, message.id)
      await block(b, conversation.id)
      await api.journalWritten()
      expect(await api.prisma.journalEntry.count({ where: { type: { contains: 'rivate' } } })).toBe(before)
      const users = (await api.prisma.user.findMany({ where: { personId: { in: [a.id, b.id] } } })).map((u) => u.id)
      expect(await api.prisma.journalEntry.count({ where: { authorId: { in: users } } })).toBe(0)

      const file = await api.call<{ messagesPrives: object }>('admin', 'GET', `/people/${a.id}/data`)
      expect(file.data.messagesPrives).toEqual({ envoyes: 1, recus: 1, precision: expect.stringContaining('privés') })
      expect(file.text).not.toContain(`secret ${RUN}`)
      expect((await api.callAs(a.token, 'GET', '/me/data')).text).toContain(`secret ${RUN}`)
      // Their own file does not repeat what the other person wrote.
      expect((await api.callAs(b.token, 'GET', '/me/data')).text).not.toContain(`secret ${RUN}`)
    })
  })

  it('les anciens messages se lisent par pages, du plus ancien au plus récent', async () => {
    const { a, b } = await pair()
    const { conversation } = await sent(a, b, '0')
    await api.prisma.privateMessage.createMany({ data: Array.from({ length: PAGE + 4 }, (_, i) => ({ conversationId: conversation.id, senderId: i % 2 ? a.id : b.id, text: String(i + 1) })) })
    const latest = (await page(a, conversation.id)).data
    expect(latest.more).toBe(true)
    expect(latest.messages.map((m) => m.text)).toEqual(Array.from({ length: PAGE }, (_, i) => String(i + 5)))
    const older = (await page(a, conversation.id, latest.messages[0].id)).data
    expect([older.more, older.messages.map((m) => m.text)]).toEqual([false, ['0', '1', '2', '3', '4']])
    // A message of another conversation is no landmark here.
    const other = await pair()
    expect(await page(a, conversation.id, (await sent(other.a, other.b)).message.id)).toMatchObject(MISSING)
  })

  it('non lus : par conversation et au total, sans rien dire à l’autre', async () => {
    const { a, b } = await pair()
    const c = await someone()
    await together(a, c)
    const first = await sent(a, b, '1')
    const second = await sent(a, b, '2')
    const removed = await sent(a, b, '3')
    await sent(c, a)
    expect([await unread(b), await unread(a), (await list(b))[0].unread]).toEqual([3, 1, 3])
    await api.callAs(a.token, 'DELETE', `/private-messages/${first.conversation.id}/messages/${removed.message.id}`)
    expect(await unread(b)).toBe(2)
    const before = (await api.callAs(a.token, 'GET', `/private-messages/${first.conversation.id}`)).text
    expect((await read(b, first.conversation.id, first.message.id)).data.unread).toBe(1)
    expect((await read(b, first.conversation.id, second.message.id)).data.unread).toBe(0)
    // Never backwards: another screen, late, says what it has read.
    expect((await read(b, first.conversation.id, first.message.id)).data.unread).toBe(0)
    expect(await unread(b)).toBe(0)
    expect((await api.callAs(a.token, 'GET', `/private-messages/${first.conversation.id}`)).text).toBe(before)
  })

  it('bloquer vaut dans les deux sens, sans l’annoncer ; l’historique reste', async () => {
    const { a, b } = await pair()
    const { conversation } = await sent(a, b)
    await sent(b, a)
    expect((await block(b, conversation.id)).data).toMatchObject({ blocked: true, canWrite: false })
    expect(await send(a, b)).toMatchObject(REFUSED)
    expect(await send(b, a)).toMatchObject(REFUSED)
    expect((await list(a))[0]).toMatchObject({ blocked: false, canWrite: false })
    expect([await contacts(a), await contacts(b)].flat()).not.toEqual(expect.arrayContaining([a.id]))
    expect(await contacts(a)).not.toContain(b.id)
    expect((await page(a, conversation.id)).data.messages).toHaveLength(2)
    // Both block: one lifting theirs is not enough.
    await block(a, conversation.id)
    await block(b, conversation.id, false)
    expect(await send(b, a)).toMatchObject(REFUSED)
    await block(a, conversation.id, false)
    await sent(b, a)
  })

  it('supprimer son message efface le texte de la base ; celui de l’autre reste', async () => {
    const { a, b } = await pair()
    const { conversation, message } = await sent(a, b, 'à effacer')
    const path = `/private-messages/${conversation.id}/messages/${message.id}`
    expect(await api.callAs(b.token, 'DELETE', path)).toMatchObject(MISSING)
    expect((await api.callAs<SentPrivateMessage>(a.token, 'DELETE', path)).data.message.text).toBeNull()
    expect((await api.prisma.privateMessage.findUniqueOrThrow({ where: { id: message.id } })).text).toBeNull()
    expect((await page(b, conversation.id)).data.messages).toEqual([{ id: message.id, mine: false, text: null, sentAt: message.sentAt }])
  })

  describe('signalement', () => {
    it('les super-administrateurs voient ce seul message, même supprimé ensuite, et le traitent', async () => {
      const { a, b } = await pair()
      const admin = await someone('admin')
      const { conversation } = await sent(a, b, 'le reste')
      const { message } = await sent(a, b, 'un message déplacé')
      const before = (await api.callAs<BootstrapData>(admin.token, 'GET', '/bootstrap')).data.privateReports!
      expect((await report(a, conversation.id, message.id)).status).toBe(400)
      expect((await report(b, conversation.id, message.id, ' Blessant ')).data).toEqual({ read: true })
      expect((await report(b, conversation.id, message.id, 'encore')).data).toEqual({ read: true })
      expect((await api.callAs<BootstrapData>(admin.token, 'GET', '/bootstrap')).data.privateReports).toBe(before + 1)
      // Only the one who reported is reminded of it.
      expect((await page(b, conversation.id)).data.messages.at(-1)).toMatchObject({ reported: true })
      expect((await page(a, conversation.id)).text).not.toContain('reported')
      await api.callAs(a.token, 'DELETE', `/private-messages/${conversation.id}/messages/${message.id}`)

      const mine = (await reports(admin)).filter((r) => r.authorId === a.id)
      expect(mine).toEqual([{ id: expect.any(String), authorId: a.id, reporterId: b.id, text: 'un message déplacé', sentAt: message.sentAt, reason: 'Blessant', createdAt: expect.any(String), handledAt: null, handledBy: null }])
      expect((await api.callAs(admin.token, 'GET', '/private-messages/reports')).text).not.toContain('le reste')
      for (const who of [a, b]) expect((await api.callAs(who.token, 'GET', '/private-messages/reports')).status).toBe(403)
      const handled = await api.callAs<PrivateMessageReport>(admin.token, 'POST', `/private-messages/reports/${mine[0].id}/handle`)
      expect(handled.data).toMatchObject({ handledAt: expect.any(String), handledBy: admin.id })
      expect((await api.call<PrivateMessageReport>('admin', 'POST', `/private-messages/reports/${mine[0].id}/handle`)).data).toEqual(handled.data)
      expect((await api.callAs<BootstrapData>(admin.token, 'GET', '/bootstrap')).data.privateReports).toBe(before)

      // The reporter's fiche is deleted: the report stays, without them. The author's: it goes too.
      await api.call('admin', 'DELETE', `/people/${b.id}`)
      expect((await reports(admin)).find((r) => r.id === mine[0].id)).toMatchObject({ reporterId: null })
      await api.call('admin', 'DELETE', `/people/${a.id}`)
      expect((await reports(admin)).some((r) => r.id === mine[0].id)).toBe(false)
    })

    it('un super-administrateur ne voit pas le signalement de son propre message, et on le dit s’il est seul', async () => {
      const [boss, b] = [await someone('admin'), await someone()]
      await together(boss, b)
      const { conversation, message } = await sent(boss, b)
      const second = (await sent(boss, b)).message
      const before = (await api.callAs<BootstrapData>(boss.token, 'GET', '/bootstrap')).data.privateReports
      expect((await report(b, conversation.id, message.id)).data).toEqual({ read: true })
      expect((await reports(boss)).some((r) => r.authorId === boss.id)).toBe(false)
      expect((await api.callAs<BootstrapData>(boss.token, 'GET', '/bootstrap')).data.privateReports).toBe(before)
      const { id } = await api.prisma.privateMessageReport.findUniqueOrThrow({ where: { messageId: message.id } })
      expect(await api.callAs(boss.token, 'POST', `/private-messages/reports/${id}/handle`)).toMatchObject(MISSING)
      expect((await api.call<PrivateMessageReport[]>('admin', 'GET', '/private-messages/reports')).data.some((r) => r.id === id)).toBe(true)

      // The others lose their password: none of them can sign in any more.
      const others = await api.prisma.user.findMany({ where: { role: 'admin', passwordHash: { not: null }, personId: { not: boss.id } }, select: { id: true, passwordHash: true } })
      await api.prisma.user.updateMany({ where: { id: { in: others.map((o) => o.id) } }, data: { passwordHash: null } })
      try {
        expect((await report(b, conversation.id, second.id)).data).toEqual({ read: false })
        expect(await api.prisma.privateMessageReport.count({ where: { messageId: second.id } })).toBe(1)
      } finally {
        for (const { id: account, passwordHash } of others) await api.prisma.user.update({ where: { id: account }, data: { passwordHash } })
      }
    })
  })

  it('une notification par conversation, sans texte ni nom, tant qu’elle n’est pas ouverte', async () => {
    const { a, b } = await pair()
    const endpoint = `https://fcm.googleapis.com/fcm/send/${RUN}`
    await sent(a, b)
    expect((await api.callAs(b.token, 'PUT', '/reminders/devices', { endpoint, ...KEYS })).data).toMatchObject({ messages: false })
    await sent(a, b)
    expect(woken).toEqual([])
    await api.callAs(b.token, 'PUT', '/reminders/devices', { endpoint, ...KEYS, messages: true })
    const { conversation, message } = await sent(a, b)
    await sent(a, b)
    await vi.waitFor(() => expect(woken).toEqual([[endpoint, 'message']]))
    await read(b, conversation.id, message.id)
    await sent(a, b)
    await vi.waitFor(() => expect(woken).toHaveLength(2))
    await block(b, conversation.id)
    await send(a, b)
    // Blocked: nothing more, and nothing to whoever wrote.
    expect(woken).toHaveLength(2)
  })

  describe('fusion de deux fiches', () => {
    it('réunit les conversations avec la même personne, garde le blocage et les non lus, et efface celle des deux fiches entre elles', async () => {
      const { a: kept, b: double, group } = await pair()
      const [friend, only] = [await someone(), await someone()]
      await api.prisma.groupMember.createMany({ data: [friend, only].map((p) => ({ groupId: group, personId: p.id })) })
      const one = await sent(friend, kept, '1')
      await read(kept, one.conversation.id, one.message.id)
      const two = await sent(friend, double, '2')
      const three = await sent(kept, friend, '3')
      await sent(double, friend, '4')
      await block(friend, two.conversation.id)
      const alone = await sent(double, only, 'seule')
      await sent(kept, double, 'à soi-même')
      await report(double, two.conversation.id, two.message.id)
      await withoutAccount(double)

      const preview = (await api.call<MergePreview>('admin', 'GET', `/people/${kept.id}/merge/${double.id}`)).data
      expect(preview.blockers).toEqual([])
      expect(preview.warnings).toEqual([expect.stringContaining('conversations privées')])
      // What an admin reads before a merge never tells whether these two people know each other, nor who they both write to.
      const strangers = (await api.call<MergePreview>('admin', 'GET', `/people/${(await someone()).id}/merge/${double.id}`)).data
      expect({ ...strangers, relations: strangers.relations.filter((r) => r.key.startsWith('private')) }).toEqual({ ...preview, blockers: [], relations: preview.relations.filter((r) => r.key.startsWith('private')) })

      const merged = await merge({ id: '', token: await api.signIn(await api.newPerson(), 'admin') }, kept, double)
      expect(merged.status, merged.text).toBe(200)
      const mine = await list(kept)
      expect(mine.map((c) => c.personId).sort()).toEqual([friend.id, only.id].sort())
      const withFriend = mine.find((c) => c.personId === friend.id)!
      expect(withFriend).toMatchObject({ unread: 1, blocked: false, canWrite: false })
      expect((await page(kept, withFriend.id)).data.messages.map((m) => [m.text, m.mine])).toEqual([['1', false], ['2', false], ['3', true], ['4', true]])
      expect((await list(friend))[0]).toMatchObject({ personId: kept.id, blocked: true, unread: 2 })
      expect((await page(kept, alone.conversation.id)).data.messages).toHaveLength(1)
      expect(await api.prisma.privateMessage.count({ where: { text: 'à soi-même', senderId: kept.id } })).toBe(0)
      expect(await api.prisma.privateMessageReport.findUnique({ where: { messageId: two.message.id } })).toMatchObject({ authorId: friend.id, reporterId: kept.id })
      expect(three.conversation.id).toBe(withFriend.id)
    })

    it('un super-administrateur n’obtient pas les messages d’un autre en fusionnant sa propre fiche', async () => {
      const { a, b } = await pair()
      await sent(a, b)
      const boss = await someone('admin')
      await withoutAccount(a)
      const refused = { status: 409, text: expect.stringContaining('vous pourriez alors les lire') }
      expect(await merge(boss, boss, a)).toMatchObject(refused)
      expect(await merge(boss, a, boss)).toMatchObject(refused)
      expect((await merge({ id: '', token: await api.signIn(await api.newPerson(), 'admin') }, boss, await someone().then(async (x) => (await withoutAccount(x), x)))).status).toBe(200)
    })
  })
})
