/**
 * Notes de suivi pastoral, par les vraies routes : qui les lit, qui les change, ce que deviennent celles d'une fiche ou d'un compte supprimés.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run pastoral.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { Account, HistoryData, JournalPage, MergePreview, PastoralNote } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { pastoralAudience } from '../realtime/audience'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`

describe.skipIf(!url)('notes de suivi pastoral, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  /** A member given the right, and an admin who was not. */
  let pastor: { personId: string; token: string }
  let admin: { personId: string; token: string }

  const account = async (role: 'admin' | 'member', seesPastoral: boolean) => {
    const personId = await api.newPerson(role)
    const token = await api.signIn(personId, role)
    await api.prisma.user.update({ where: { personId }, data: { seesPastoral } })
    return { personId, token }
  }
  const read = async (token: string) => (await api.callAs<HistoryData>(token, 'GET', '/history/pastoral')).data.pastoralNotes!.map((n) => n.text)
  const write = async (token: string, personId: string, text = `${RUN} note`) => {
    const res = await api.callAs<PastoralNote>(token, 'POST', '/pastoral-notes', { personId, text })
    expect(res.status, res.text).toBe(201)
    return res.data
  }

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    pastor = await account('member', true)
    admin = await account('admin', false)
  })
  afterAll(() => api.stop())

  it('se donne compte par compte, et se perd en changeant de type de compte', async () => {
    const other = await account('member', false)
    const { id } = await api.prisma.user.findUniqueOrThrow({ where: { personId: other.personId } })
    const status = async () => (await api.callAs(other.token, 'GET', '/history/pastoral')).status
    expect(await status()).toBe(403)
    expect((await api.callAs(pastor.token, 'PUT', `/accounts/${id}/pastoral`, { seesPastoral: true })).status).toBe(403)
    expect((await api.call('admin', 'PUT', `/accounts/${id}/pastoral`, { seesPastoral: 'oui' })).status).toBe(400)
    expect(await api.call<Account>('admin', 'PUT', `/accounts/${id}/pastoral`, { seesPastoral: true })).toMatchObject({ status: 200, data: { seesPastoral: true, role: 'member' } })
    expect(await status()).toBe(200)
    expect(await api.call<Account>('admin', 'PATCH', `/accounts/${id}`, { role: 'admin' })).toMatchObject({ status: 200, data: { seesPastoral: false } })
  })

  it('personne ne lit ni n’écrit de note sur soi, même avec le droit', async () => {
    const note = await write(pastor.token, api.ids.admin, `${RUN} sur un responsable`)
    expect(await read(pastor.token)).toContain(note.text)
    expect((await api.call('admin', 'GET', '/history/pastoral')).text).not.toContain(note.text)
    expect((await api.call('admin', 'GET', `/people/${api.ids.admin}/data`)).text).not.toContain(note.text)
    expect((await api.call('admin', 'PATCH', `/pastoral-notes/${note.id}`, { text: 'x' })).status).toBe(404)
    expect((await api.call('admin', 'DELETE', `/pastoral-notes/${note.id}`)).status).toBe(404)
    expect((await api.callAs(pastor.token, 'POST', '/pastoral-notes', { personId: pastor.personId, text: 'x' })).status).toBe(403)
  })

  it('seul l’auteur modifie, toute personne qui a le droit supprime', async () => {
    const note = await write(pastor.token, api.ids.member)
    expect(note).toMatchObject({ personId: api.ids.member, authorId: pastor.personId })
    expect((await api.call('admin', 'PATCH', `/pastoral-notes/${note.id}`, { text: 'x' })).status).toBe(403)
    const edited = await api.callAs<PastoralNote>(pastor.token, 'PATCH', `/pastoral-notes/${note.id}`, { text: 'corrigée', previous: { text: note.text } })
    expect(edited).toMatchObject({ status: 200, data: { text: 'corrigée', editedAt: expect.any(String), createdAt: note.createdAt } })
    expect((await api.callAs(pastor.token, 'PATCH', `/pastoral-notes/${note.id}`, { text: 'autre', previous: { text: note.text } })).status).toBe(409)
    expect((await api.callAs(pastor.token, 'PATCH', `/pastoral-notes/${note.id}`, { text: '  ' })).status).toBe(400)
    expect((await api.callAs(admin.token, 'DELETE', `/pastoral-notes/${note.id}`)).status).toBe(403)
    expect((await api.call('admin', 'DELETE', `/pastoral-notes/${note.id}`)).status).toBe(204)
  })

  it('la fusion garde les notes, sans en parler à qui n’a pas le droit', async () => {
    const [kept, absorbed] = [await api.newPerson('Gardée'), await api.newPerson('Doublon')]
    await write(pastor.token, absorbed, `${RUN} doublon`)
    const fields = ['firstName', 'lastName', 'gender', 'email', 'phone', 'address', 'city', 'birthdate', 'status', 'tags', 'joinedAt', 'notes']
    const choices = Object.fromEntries(fields.map((field) => [field, 'kept']))
    const preview = (token?: string) => {
      const path = `/people/${kept}/merge/${absorbed}`
      return token ? api.callAs<MergePreview>(token, 'GET', path) : api.call<MergePreview>('admin', 'GET', path)
    }
    expect((await preview(admin.token)).text).not.toContain('pastoral')
    expect((await preview()).text).toContain('Notes de suivi pastoral')
    expect(await api.callAs(admin.token, 'POST', `/people/${kept}/merge`, { absorbedId: absorbed, choices })).toMatchObject({ status: 200 })
    expect(await api.prisma.pastoralNote.count({ where: { personId: kept } })).toBe(1)
  })

  it('un compte retiré laisse ses notes, sans auteur ; une fiche supprimée emporte les siennes', async () => {
    const [author, about] = [await account('member', true), await api.newPerson('Suivie')]
    const note = await write(author.token, about)
    const { id } = await api.prisma.user.findUniqueOrThrow({ where: { personId: author.personId } })
    // Its lines in the journal lose their author: erased here, as nothing will find them later.
    await api.journalWritten()
    await api.prisma.journalEntry.deleteMany({ where: { authorId: id } })
    expect((await api.call('admin', 'DELETE', `/accounts/${id}`)).status).toBe(204)
    const row = () => api.prisma.pastoralNote.findUnique({ where: { id: note.id } })
    expect(await row()).toMatchObject({ authorId: null })
    expect((await api.call('admin', 'DELETE', `/people/${about}`)).status).toBe(204)
    expect(await row()).toBeNull()
  })

  it('le journal dit qui a écrit, jamais sur qui ni quoi', async () => {
    const note = await write(pastor.token, api.ids.member, `${RUN} secret`)
    await api.journalWritten()
    const { data, text } = await api.callAs<JournalPage>(admin.token, 'GET', '/journal?type=pastoralNote')
    expect(data.entries.some((e) => e.objectId === note.id)).toBe(true)
    expect(text).not.toContain('secret')
    expect(text).not.toContain(api.ids.member)
  })

  it('le temps réel prévient ceux qui ont le droit, sauf la personne concernée', async () => {
    const told = async (personId: string) => (await api.prisma.user.findMany({ where: { AND: [pastoralAudience({ personId }), { person: { lastName: RUN } }] } })).map((u) => u.personId)
    expect(await told(api.ids.member)).toEqual(expect.arrayContaining([pastor.personId, api.ids.admin]))
    expect(await told(api.ids.admin)).not.toContain(api.ids.admin)
    expect(await told(api.ids.member)).not.toContain(admin.personId)
  })
})
