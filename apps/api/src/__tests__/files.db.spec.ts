/**
 * Fichiers des chants et des groupes, par les vraies routes : ce qui est accepté, qui les lit, et ce qui part avec le chant ou le groupe.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run files.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { BootstrapData, Group, Plan, Song, StoredFile, Team } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { fileType, MAX_FILE_MB, MAX_SONG_FILES, MB } from '../files/rules'
import { YEAR } from './future'
import { startApi, type Who } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const bytes = (text: string) => Buffer.from(text, 'latin1')

it('le type vient du contenu : PDF, MP3 et M4A, rien d’autre', () => {
  expect(fileType(bytes('%PDF-1.7'))).toBe('application/pdf')
  expect(fileType(bytes('ID3\x04'))).toBe('audio/mpeg')
  for (const start of ['\xff\xfb\x90', '\xff\xf3\x90', '\xff\xfa\x90']) expect(fileType(bytes(start)), start).toBe('audio/mpeg')
  expect(fileType(bytes('\0\0\0\x1cftypM4A '))).toBe('audio/mp4')
  for (const other of ['', '<html>', 'GIF89a', 'PK\x03\x04', '\0\0\0\x1cftypisom', '\xff\xf1\x50', '\xff\xfe<', ' %PDF-']) expect(fileType(bytes(other)), other).toBeNull()
})

describe.skipIf(!url)('fichiers, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>

  const form = (content: string | Uint8Array<ArrayBuffer> = '%PDF-1.7 essai', name = 'Partition été.pdf', id?: string) => {
    const data = new FormData()
    if (id) data.set('id', id)
    data.set('name', name)
    data.set('file', new Blob([content]), 'x')
    return data
  }
  const make = async <T = { id: string }>(path: string, body: object, who: Who = 'admin') => {
    const res = await api.call<T>(who, 'POST', path, body)
    expect(res.status, `${path} ${res.text}`).toBe(201)
    return res.data
  }
  const newSong = () => make<Song>('/songs', { title: RUN, sections: [{ type: 'couplet', text: 'Paroles inventées' }] })
  const newGroup = (more: object = {}) => make<Group>('/groups', { name: RUN, category: 'maison', access: 'open', ...more })
  const listed = async (who: Who) => (await api.call<BootstrapData>(who, 'GET', '/bootstrap')).data.files.map((f) => f.id)
  const read = (who: Who, id: string) => api.call(who, 'GET', `/files/${id}`)

  beforeAll(async () => {
    api = await startApi(url!, RUN)
  })
  afterAll(async () => {
    await api.prisma.plan.deleteMany({ where: { title: RUN } })
    await api.prisma.song.deleteMany({ where: { title: RUN } })
    for (const table of ['group', 'team', 'serviceType'] as const) await (api.prisma[table] as typeof api.prisma.group).deleteMany({ where: { name: RUN } })
    await api.stop()
  })

  it('déposé puis relu à l’identique, et supprimé avec le chant', async () => {
    const song = await newSong()
    const content = new Uint8Array(3 * MB).map((_, i) => i * 7)
    content.set(bytes('ID3'))
    const file = await make<StoredFile>(`/songs/${song.id}/files`, form(content, ' Voix d’alto.mp3 '))
    expect(file).toEqual({ id: file.id, songId: song.id, name: 'Voix d’alto.mp3', type: 'audio/mpeg', size: content.length })
    const token = await api.signIn(await api.newPerson('Lecteur'), 'admin')
    const res = await fetch(`${api.base}/api/files/${file.id}`, { headers: { authorization: `Bearer ${token}` } })
    expect(Object.fromEntries(res.headers)).toMatchObject({ 'content-type': 'audio/mpeg', 'content-disposition': 'attachment', 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' })
    expect(Buffer.from(await res.arrayBuffer()).equals(Buffer.from(content))).toBe(true)
    expect((await fetch(`${api.base}/api/files/${file.id}`)).status).toBe(401)
    expect((await api.call('admin', 'DELETE', `/songs/${song.id}`)).status).toBe(204)
    expect(await api.prisma.fileContent.count({ where: { fileId: file.id } })).toBe(0)
  })

  it('envoyé plusieurs fois après une coupure : un seul fichier, une seule ligne au journal', async () => {
    const { id: groupId } = await newGroup()
    const id = randomUUID()
    const answers = await Promise.all([1, 2, 3].map(() => api.call<StoredFile>('admin', 'POST', `/groups/${groupId}/files`, form(undefined, undefined, id))))
    for (const a of answers) expect(a).toMatchObject({ status: 201, data: { id, groupId, name: 'Partition été.pdf' } })
    await api.journalWritten()
    expect(await api.prisma.journalEntry.count({ where: { type: 'file', objectId: id } })).toBe(1)
    expect((await api.call('admin', 'POST', `/groups/${groupId}/files`, form('%PDF-autre', undefined, id))).status).toBe(409)
  })

  it('refuse un autre type, un fichier vide ou absent, trop lourd, un de trop, un chant inconnu', async () => {
    const { id } = await newSong()
    const path = `/songs/${id}/files`
    expect(await api.call('admin', 'POST', path, form('<script>', 'faux.pdf'))).toMatchObject({ status: 400, text: expect.stringContaining('PDF, MP3 et M4A') })
    for (const body of [form(''), { name: 'x' }]) expect(await api.call('admin', 'POST', path, body)).toMatchObject({ status: 400, text: expect.stringContaining('Aucun fichier reçu') })
    expect((await api.call('admin', 'POST', path, form(undefined, ' '))).status).toBe(400)
    const heavy = new Uint8Array(MAX_FILE_MB * MB + 1)
    heavy.set(bytes('%PDF-'))
    expect(await api.call('admin', 'POST', path, form(heavy))).toMatchObject({ status: 413, text: expect.stringContaining('Envoi trop volumineux.') })
    expect((await api.call('admin', 'POST', `/songs/${randomUUID()}/files`, form())).status).toBe(404)
    await api.prisma.storedFile.createMany({ data: Array.from({ length: MAX_SONG_FILES - 1 }, () => ({ songId: id, name: 'x', type: 'application/pdf', size: 1 })) })
    const last = await Promise.all([1, 2].map(() => api.call('admin', 'POST', path, form())))
    expect(last.map((r) => r.status).sort()).toEqual([201, 409])
  })

  it('un chant : lu par qui y sert, jamais par les autres ni modifié par eux', async () => {
    const song = await newSong()
    const file = await make<StoredFile>(`/songs/${song.id}/files`, form())
    expect(await read('member', file.id)).toMatchObject({ status: 404 })
    expect(await listed('member')).not.toContain(file.id)
    for (const [method, path, body] of [['POST', `/songs/${song.id}/files`, form()], ['DELETE', `/songs/${song.id}/files/${file.id}`, undefined]] as const) expect((await api.call('member', method, path, body)).status).toBe(403)

    const type = await make('/service-types', { name: RUN, defaultTime: '10:00' })
    const team = await make<Team>('/teams', { name: RUN, positions: ['Chant'], serviceTypeIds: [type.id] })
    const plan = await make<Plan>('/plans', { serviceTypeId: type.id, title: RUN, date: `${YEAR}-01-06T09:00:00.000Z` })
    await make(`/plans/${plan.id}/items`, { kind: 'song', title: RUN, durationMin: 3, songId: song.id })
    await make(`/plans/${plan.id}/assignments`, { personId: api.ids.member, teamId: team.id, position: 'Chant' })
    expect(await listed('member')).toContain(file.id)
    expect(await read('member', file.id)).toMatchObject({ status: 200, text: '%PDF-1.7 essai' })
  })

  it('un groupe : lu par ses membres, géré par son responsable, plus rien après le départ', async () => {
    const group = await newGroup({ leaderId: api.ids.member })
    const file = await make<StoredFile>(`/groups/${group.id}/files`, form(), 'member')
    const other = await api.signIn(await api.newPerson('Autre'), 'member')
    expect((await api.callAs(other, 'GET', `/files/${file.id}`)).status).toBe(404)
    expect((await api.callAs(other, 'DELETE', `/groups/${group.id}/files/${file.id}`)).status).toBe(403)
    expect((await api.callAs(other, 'POST', `/groups/${group.id}/join`)).status).toBeLessThan(300)
    expect((await api.callAs(other, 'GET', `/files/${file.id}`)).status).toBe(200)
    expect((await api.callAs(other, 'POST', `/groups/${group.id}/files`, form())).status).toBe(403)
    // The file of a group cannot be removed through another one.
    expect((await api.call('admin', 'DELETE', `/groups/${(await newGroup()).id}/files/${file.id}`)).status).toBe(404)
    expect((await api.callAs(other, 'DELETE', `/groups/${group.id}/members/${(await api.prisma.user.findFirstOrThrow({ where: { person: { firstName: 'Autre', lastName: RUN } } })).personId}`)).status).toBeLessThan(300)
    expect((await api.callAs(other, 'GET', `/files/${file.id}`)).status).toBe(404)

    const secret = await newGroup({ access: 'confidential' })
    const hidden = await make<StoredFile>(`/groups/${secret.id}/files`, form())
    expect((await api.callAs(other, 'GET', `/files/${hidden.id}`)).status).toBe(404)
    expect((await api.callAs(other, 'POST', `/groups/${secret.id}/files`, form())).status).toBe(404)
  })
})
