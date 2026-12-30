/**
 * Paroles des chants, lues à la demande. Contre une vraie base : /bootstrap et ces lectures réunis rendent exactement
 * ce que /bootstrap envoyait en entier avant, à ceux-là seuls qui le recevaient.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run lyrics.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { BootstrapData, FullSong, HistoryData, Permission, Song } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PERMISSIONS } from '../access-roles/rules'
import { SONG_INCLUDE, toSong } from '../common/mappers'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
/** Invented. The spaces and blank lines must come back as typed. */
const TEXT = `  Lampe ${RUN}\n\nau bord du chemin  `
const READERS: Permission[] = ['songs', 'planning']

describe.skipIf(!url)('paroles à la demande, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  const tokens: Record<string, string> = {}
  let plan: string
  let empty: string
  /** Two songs of the plan, one of them without lyrics as before sections existed, and one out of any plan. */
  let sung: string
  let bare: string
  let unused: string
  const get = <T>(name: string, path: string) => api.callAs<T>(tokens[name], 'GET', path)
  const songsOf = async (name: string) => (await get<BootstrapData>(name, '/bootstrap')).data.songs
  const lyrics = async (name: string, path: string) => {
    const { status, data } = await get<HistoryData>(name, path)
    expect(status, `${name} ${path}`).toBe(200)
    return data.songLyrics!
  }
  const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1)

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    const { prisma } = api
    tokens.admin = await api.signIn(await api.newPerson('Admin'), 'admin')
    for (const permission of PERMISSIONS) {
      const personId = await api.newPerson(permission)
      tokens[permission] = await api.signIn(personId, 'member')
      await prisma.accessRole.create({ data: { name: `${RUN} ${permission}`, permissions: [permission], users: { connect: { personId } } } })
    }
    const member = await api.newPerson('Membre')
    tokens.membre = await api.signIn(member, 'member')

    const song = async (title: string, sections: object[]) => (await prisma.song.create({ data: { title: `${RUN} ${title}`, sections, arrangements: { create: { name: 'Principal', key: 'Sol' } } } })).id
    sung = await song('chanté', [{ type: 'couplet', number: 1, text: TEXT }, { type: 'refrain', text: 'Refrain inventé' }])
    bare = await song('nu', [{ type: 'autre', text: ' \n ' }])
    unused = await song('jamais prévu', [{ type: 'pont', text: TEXT }])
    const type = await prisma.serviceType.create({ data: { name: RUN, defaultTime: '10:00' } })
    const team = await prisma.team.create({ data: { name: RUN, tag: RUN, positions: ['Chant'] } })
    const newPlan = async (songIds: string[]) =>
      (await prisma.plan.create({
        data: {
          title: RUN, serviceTypeId: type.id, date: new Date('2030-01-06T09:00:00Z'),
          items: { create: [...songIds.map((songId, position) => ({ kind: 'song' as const, title: 'x', durationMin: 3, position, songId })), { kind: 'item', title: 'Prière', durationMin: 3, position: 9 }] },
          assignments: { create: { personId: member, teamId: team.id, position: 'Chant', status: 'confirmed' } },
        },
      })).id
    plan = await newPlan([sung, bare, sung])
    empty = await newPlan([])
  }, 60_000)

  afterAll(async () => {
    const { prisma } = api
    await prisma.plan.deleteMany({ where: { title: RUN } })
    await prisma.song.deleteMany({ where: { title: { startsWith: RUN } } })
    for (const table of ['team', 'serviceType', 'accessRole'] as const) await (prisma[table] as typeof prisma.team).deleteMany({ where: { name: { startsWith: RUN } } })
    await api.stop()
  })

  it('démarrage et paroles réunis : tout ce qui était envoyé avant, à un admin et aux deux droits qui les lisent', async () => {
    const before = JSON.parse(JSON.stringify((await api.prisma.song.findMany({ include: SONG_INCLUDE, orderBy: { title: 'asc' } })).map(toSong))) as FullSong[]
    for (const name of ['admin', ...READERS]) {
      const now = await Promise.all((await songsOf(name)).map(async (song) => ({ ...song, ...(await lyrics(name, `/history/songs/${song.id}`))[0] })))
      expect(now, name).toEqual(before)
    }
    expect(before.find((s) => s.id === sung)!.sections[0].text).toBe(TEXT)
  })

  it('le démarrage dit si un chant a des paroles, sans aucune parole', async () => {
    for (const name of ['admin', ...READERS]) {
      const { text, data } = await get<BootstrapData>(name, '/bootstrap')
      expect(text, name).not.toContain(`Lampe ${RUN}`)
      expect(text, name).not.toContain('songLyrics')
      expect(Object.fromEntries(data.songs.map((s) => [s.id, s.hasLyrics])), name).toMatchObject({ [sung]: true, [bare]: false, [unused]: true })
    }
  })

  it('un plan rend en une fois les paroles de ses chants, et d’eux seuls', async () => {
    const read = await lyrics('planning', `/history/plans/${plan}/songs`)
    expect(read.map((l) => l.id).sort()).toEqual([sung, bare].sort())
    const each = [...(await lyrics('admin', `/history/songs/${sung}`)), ...(await lyrics('admin', `/history/songs/${bare}`))]
    expect([...read].sort(byId)).toEqual(each.sort(byId))
    for (const path of [`/history/plans/${empty}/songs`, `/history/plans/${randomUUID()}/songs`, `/history/songs/${randomUUID()}`]) expect(await lyrics('admin', path)).toEqual([])
  })

  it('un membre reçoit les chants où il sert comme avant, sans paroles ni rien de nouveau ; les autres droits non plus', async () => {
    const mine = (await songsOf('membre')) as (Song & { sections: unknown[] })[]
    expect(mine.map((s) => s.id).sort()).toEqual([sung, bare].sort())
    for (const song of mine) {
      expect(song.sections).toEqual([])
      expect(song).not.toHaveProperty('hasLyrics')
    }
    for (const name of ['membre', ...PERMISSIONS.filter((p) => !READERS.includes(p))]) {
      expect((await get(name, '/bootstrap')).text, name).not.toContain(`Lampe ${RUN}`)
      for (const path of [`/history/songs/${sung}`, `/history/plans/${plan}/songs`]) expect((await get(name, path)).status, `${name} ${path}`).toBe(403)
    }
  })

  it('un écran qui n’a pas reçu les paroles ne peut pas les effacer ni les remplacer', async () => {
    const send = (body: object) => api.callAs<FullSong>(tokens.songs, 'PATCH', `/songs/${sung}`, body)
    const saved = await lyrics('songs', `/history/songs/${sung}`)
    // A tab opened before the update: it believes that the song has none.
    expect((await send({ sections: [{ type: 'couplet', text: 'Retapé' }], previous: { sections: [] } })).status).toBe(409)
    expect((await send({ sections: [] })).status).toBe(400)
    const { status, data } = await send({ author: 'Autrice inventée', previous: { author: '' } })
    expect(status).toBe(200)
    expect(data).toMatchObject({ author: 'Autrice inventée', hasLyrics: true, sections: saved[0].sections })
    expect(await lyrics('songs', `/history/songs/${sung}`)).toEqual(saved)
  })
})
