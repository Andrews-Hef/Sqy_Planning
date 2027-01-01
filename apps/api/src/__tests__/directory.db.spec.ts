/**
 * Annuaire des membres, par les vraies routes : personne n'y figure sans l'avoir choisi, et seul ce qu'il montre sort.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run directory.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { Directory } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adultIfBornBy, isMinor } from '../directory/rules'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const NOTHING = { showPhone: false, showEmail: false, showCity: false, showBirthday: false }
const ALL = { showPhone: true, showEmail: true, showCity: true, showBirthday: true }

it('majeur le jour de ses 18 ans', () => {
  expect(adultIfBornBy('2027-01-01')).toEqual(new Date('2009-01-01'))
  expect(isMinor(new Date('2009-01-01'), '2027-01-01')).toBe(false)
  expect(isMinor(new Date('2009-01-02'), '2027-01-01')).toBe(true)
  expect(isMinor(new Date('2008-02-29'), '2026-02-28')).toBe(true)
  expect(isMinor(null, '2027-01-01')).toBe(false)
})

describe.skipIf(!url)('annuaire des membres, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let me: string

  const seen = async (who: 'admin' | 'member' = 'admin') => (await api.call<Directory>(who, 'GET', '/directory')).data.people.find((p) => p.id === me)
  const choose = (choices: object) => api.call<Directory>('member', 'PUT', '/directory/me', { listed: true, ...NOTHING, ...choices })
  const change = (data: object) => api.prisma.person.update({ where: { id: me }, data })

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    me = api.ids.member
    await change({ phone: '0600000000', email: `${RUN}@exemple.fr`, city: 'Ville inventée', address: 'rue secrète', birthdate: new Date('1980-05-06'), status: 'membre' })
  })
  afterAll(() => api.stop())

  it('personne n’y figure sans l’avoir choisi ; seul ce qui est coché se voit', async () => {
    expect((await api.call<Directory>('member', 'GET', '/directory')).data).toMatchObject({ mine: null, minor: false })
    expect(await seen()).toBeUndefined()

    const name = { id: me, firstName: expect.any(String), lastName: RUN }
    expect((await choose({})).data.mine).toEqual(NOTHING)
    expect(await seen()).toEqual(name)
    await choose({ showCity: true })
    expect(await seen()).toEqual({ ...name, city: 'Ville inventée' })
    await choose(ALL)
    expect(await seen()).toEqual({ ...name, phone: '0600000000', email: `${RUN}@exemple.fr`, city: 'Ville inventée', birthday: '05-06' })

    expect((await choose({ listed: false, ...ALL })).data.mine).toBeNull()
    expect(await seen()).toBeUndefined()
  })

  it('un mineur ne peut pas y figurer, ni y rester ; un inactif en sort', async () => {
    await choose(ALL)
    await change({ birthdate: new Date(Date.now() - 10 * 365 * 24 * 3600_000) })
    expect(await seen()).toBeUndefined()
    expect((await api.call<Directory>('member', 'GET', '/directory')).data.minor).toBe(true)
    expect((await choose(ALL)).status).toBe(409)
    // Leaving is always possible.
    expect((await choose({ listed: false })).status).toBe(200)

    await change({ birthdate: null })
    await choose(ALL)
    expect(await seen()).toBeDefined()
    await change({ status: 'inactif' })
    expect(await seen()).toBeUndefined()
    await change({ status: 'membre' })
  })

  it('le compte retiré emporte le choix', async () => {
    await choose(ALL)
    const { id } = await api.prisma.user.findUniqueOrThrow({ where: { personId: me } })
    expect(await api.prisma.directoryEntry.count({ where: { userId: id } })).toBe(1)
    await api.prisma.user.delete({ where: { id } })
    expect(await api.prisma.directoryEntry.count({ where: { userId: id } })).toBe(0)
  })
})
