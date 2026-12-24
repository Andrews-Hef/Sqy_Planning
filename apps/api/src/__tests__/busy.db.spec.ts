/**
 * Toutes les connexions à la base sont prises (une salle entière recharge en même temps) : les demandes attendent leur tour.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run busy.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import { PrismaPg } from '@prisma/adapter-pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { isBusy } from '../common/prisma-exception.filter'
import { PrismaClient } from '../generated/prisma/client'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const run = `busy-${randomUUID()}`
const eventId = randomUUID()

/** Connections of the pool (default of `pg`). */
const POOL = 10

describe.skipIf(!url)('base très occupée', () => {
  let api: Awaited<ReturnType<typeof startApi>>

  beforeAll(async () => {
    api = await startApi(url!, run)
    await api.prisma.calendarEvent.create({ data: { id: eventId, title: run, category: 'culte', start: new Date(), durationMin: 60 } })
  })
  afterAll(async () => {
    if (!api) return
    await api.prisma.calendarEvent.deleteMany({ where: { id: eventId } })
    await api.stop()
  })

  it('une lecture et un pointage attendent plus de deux secondes au lieu d’être refusés', async () => {
    const busy = Promise.all(Array.from({ length: POOL }, () => api.prisma.$queryRaw`SELECT 1 FROM (SELECT pg_sleep(3)) AS pause`))
    const answers = await Promise.all([
      api.call('member', 'GET', '/bootstrap'),
      api.call('admin', 'POST', '/check-ins', { id: randomUUID(), personId: api.ids.member, eventId, eventName: run, date: new Date().toISOString() }),
    ])
    await busy
    expect(answers.map((a) => a.status)).toEqual([200, 201])
    expect(await api.prisma.checkIn.count({ where: { eventId } })).toBe(1)
  })

  it('une attente trop longue est reconnue (texte écrit par Prisma)', async () => {
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url!, max: 1 }), transactionOptions: { maxWait: 100 } })
    const busy = prisma.$queryRaw`SELECT 1 FROM (SELECT pg_sleep(0.5)) AS pause`.then(() => {})
    const refusal = await prisma.$transaction((tx) => tx.user.count()).catch((err) => err)
    await busy
    await prisma.$disconnect()
    expect(isBusy(refusal)).toBe(true)
  })
})
