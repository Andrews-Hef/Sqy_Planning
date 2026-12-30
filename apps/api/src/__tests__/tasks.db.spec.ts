/**
 * Tâches ouvertes au démarrage et historique complet réservé aux admins, sur une vraie base.
 * Ignoré sans TEST_DATABASE_URL. Seules les données fictives de cet essai sont supprimées.
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { BootstrapData, HistoryData } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const open = randomUUID()
const done = randomUUID()

describe.skipIf(!url)('tâches au démarrage et dans l’historique, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let assignee: string

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    assignee = (await api.prisma.user.findUniqueOrThrow({ where: { personId: api.ids.admin } })).id
    const links = { personId: api.ids.member, assigneeId: assignee, dueDate: new Date('2026-12-24') }
    await api.prisma.task.createMany({ data: [
      { id: open, title: `${RUN} à faire`, details: 'Détail ouvert', ...links },
      { id: done, title: `${RUN} terminée`, details: 'Détail terminé', ...links, doneAt: new Date('2026-12-23T12:00:00Z') },
    ] })
  })

  afterAll(async () => {
    if (!api) return
    await api.prisma.task.deleteMany({ where: { id: { in: [open, done] } } })
    await api.stop()
  })

  it('l’admin reçoit seulement les tâches ouvertes au démarrage, avec leurs liens', async () => {
    const res = await api.call<BootstrapData>('admin', 'GET', '/bootstrap')
    expect(res.status).toBe(200)
    const tasks = res.data.tasks ?? []
    expect(tasks.every((t) => !t.doneAt)).toBe(true)
    expect(tasks.find((t) => t.id === open)).toMatchObject({
      title: `${RUN} à faire`, details: 'Détail ouvert', dueDate: '2026-12-24',
      personId: api.ids.member, assigneeId: assignee,
    })
    expect(tasks.some((t) => t.id === done)).toBe(false)
  })

  it('l’historique admin contient toutes les tâches, ouvertes et terminées, avec leurs détails', async () => {
    const res = await api.call<Partial<HistoryData>>('admin', 'GET', '/history/tasks')
    expect(res.status).toBe(200)
    const tasks = res.data.tasks ?? []
    expect(tasks.filter((t) => t.id === open || t.id === done)).toHaveLength(2)
    expect(tasks.find((t) => t.id === open)).toMatchObject({ details: 'Détail ouvert', personId: api.ids.member, assigneeId: assignee, dueDate: '2026-12-24' })
    expect(tasks.find((t) => t.id === done)).toMatchObject({
      title: `${RUN} terminée`, details: 'Détail terminé', personId: api.ids.member, assigneeId: assignee,
      dueDate: '2026-12-24', doneAt: '2026-12-23T12:00:00.000Z',
    })
  })

  it('un membre ne reçoit aucune tâche et ne peut pas lire l’historique', async () => {
    const bootstrap = await api.call<BootstrapData>('member', 'GET', '/bootstrap')
    expect(bootstrap.status).toBe(200)
    expect(bootstrap.data).not.toHaveProperty('tasks')
    expect((await api.call('member', 'GET', '/history/tasks')).status).toBe(403)
  })

  it('terminer puis rouvrir une tâche actualise les deux lectures', async () => {
    expect((await api.call('admin', 'PATCH', `/tasks/${open}`, { done: true })).status).toBe(200)
    const bootstrap = await api.call<BootstrapData>('admin', 'GET', '/bootstrap')
    expect(bootstrap.data.tasks?.some((t) => t.id === open)).toBe(false)
    const history = await api.call<Partial<HistoryData>>('admin', 'GET', '/history/tasks')
    expect(history.data.tasks?.find((t) => t.id === open)?.doneAt).toEqual(expect.any(String))
    expect((await api.call('admin', 'PATCH', `/tasks/${open}`, { done: false })).status).toBe(200)
    const reopened = await api.call<BootstrapData>('admin', 'GET', '/bootstrap')
    expect(reopened.data.tasks?.find((t) => t.id === open)).toMatchObject({ personId: api.ids.member, assigneeId: assignee })
  })
})
