/**
 * Suppression entre deux lectures : une page ouverte pendant qu'un autre admin supprime ce qu'elle affiche.
 * Prisma lit une ligne, puis ce qu'elle désigne : sans lecture d'un seul instant, la seconde n'existait plus et la réponse était une erreur 500.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run read-while-deleting.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import { setTimeout } from 'node:timers/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Prisma } from '../generated/prisma/client'
import { YEAR } from './future'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const at = (hour: number) => new Date(`${YEAR}-01-06T${hour}:00:00Z`)

describe.skipIf(!url)('suppression entre deux lectures, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  const ids = { type: randomUUID(), team: randomUUID(), plan: randomUUID() }

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    const { prisma } = api
    await prisma.serviceType.create({ data: { id: ids.type, name: RUN, defaultTime: '10:00' } })
    await prisma.team.create({ data: { id: ids.team, name: RUN, tag: RUN, positions: ['a'], serviceTypes: { connect: { id: ids.type } } } })
    await prisma.plan.create({ data: { id: ids.plan, serviceTypeId: ids.type, title: RUN, date: at(10) } })
    await prisma.person.update({ where: { id: api.ids.member }, data: { tags: [RUN] } })
  })
  afterAll(async () => {
    if (!api) return
    await api.prisma.calendarEvent.deleteMany({ where: { title: RUN } })
    await api.prisma.plan.deleteMany({ where: { serviceTypeId: ids.type } })
    await api.prisma.team.deleteMany({ where: { name: RUN } })
    await api.prisma.serviceType.deleteMany({ where: { id: ids.type } })
    await api.stop()
  })

  const table = (name: string) => Prisma.raw(`"${name}"`)
  /** Deletes the row while `call` is reading: it has read what points to the row, and waits to read the row itself. */
  async function deletedDuring<T>(target: { table: string; id: string }, call: () => Promise<T>, pausedOn?: string) {
    let answer!: Promise<T>
    let start = () => {}
    const started = new Promise<void>((resolve) => (start = resolve))
    let resume = () => {}
    const resumed = new Promise<void>((resolve) => (resume = resolve))
    // For a request that reads the same table first: stopped just after, on another table.
    const pause = api.prisma.$transaction(async (tx) => {
      if (pausedOn) await tx.$executeRaw`LOCK TABLE ${table(pausedOn)} IN ACCESS EXCLUSIVE MODE`
      start()
      if (pausedOn) await resumed
    })
    await started
    if (pausedOn) {
      answer = call()
      await setTimeout(200)
    }
    await api.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`LOCK TABLE ${table(target.table)} IN ACCESS EXCLUSIVE MODE`
      await tx.$executeRaw`DELETE FROM ${table(target.table)} WHERE "id" = ${target.id}`
      if (pausedOn) resume()
      else answer = call()
      await pause
      await setTimeout(300)
    })
    return answer
  }

  const newPlan = async () =>
    ({ table: 'plans', id: (await api.prisma.plan.create({ data: { serviceTypeId: ids.type, title: RUN, date: at(15), assignments: { create: { personId: api.ids.member, teamId: ids.team, position: 'a' } } } })).id })

  it('données d’une personne, pendant la suppression d’un événement où elle est inscrite', async () => {
    for (const [who, path] of [['admin', `/people/${api.ids.member}/data`], ['member', '/me/data']] as const) {
      const { id } = await api.prisma.calendarEvent.create({ data: { title: RUN, category: 'culte', start: at(12), durationMin: 60, checkInEnabled: false, registrations: { create: { personId: api.ids.member, seats: 1, status: 'confirmed' } } } })
      expect((await deletedDuring({ table: 'events', id }, () => api.call(who, 'GET', path))).status, path).toBe(200)
    }
  })

  it('journal, pendant la suppression de la fiche d’un auteur', async () => {
    const id = await api.newPerson()
    await api.signIn(id, 'admin')
    const { id: authorId } = await api.prisma.user.findUniqueOrThrow({ where: { personId: id } })
    const entry = await api.prisma.journalEntry.create({ data: { authorId, action: 'update', type: 'song' } })
    try {
      expect((await deletedDuring({ table: 'people', id }, () => api.call('admin', 'GET', '/journal'))).status).toBe(200)
    } finally {
      await api.prisma.journalEntry.delete({ where: { id: entry.id } })
    }
  })

  it('inscription à un poste ouvert, pendant la suppression de son équipe : le poste n’existe plus', async () => {
    const { id } = await api.prisma.team.create({ data: { name: RUN, tag: RUN, positions: ['b'], serviceTypes: { connect: { id: ids.type } } } })
    const open = await api.prisma.openPosition.create({ data: { planId: ids.plan, teamId: id, position: 'b', seats: 1 } })
    expect((await deletedDuring({ table: 'teams', id }, () => api.call('member', 'POST', `/open-positions/${open.id}/sign-up`, {}))).status).toBe(404)
  })

  it('proposition d’affectations, pendant la suppression d’un autre plan', async () => {
    expect((await deletedDuring(await newPlan(), () => api.call('admin', 'GET', `/plans/${ids.plan}/proposal`), 'teams')).status).toBe(200)
  })
})
