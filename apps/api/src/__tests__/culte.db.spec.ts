/**
 * La trame du sabbat, les rôles et ce que chacun prépare pour le moment qui lui est confié, contre une vraie base et par les routes.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run culte.db
 */
import type { Plan, ServiceType, TemplateItem } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startApi, type Who } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `culte-${Date.now()}`
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString()

describe.skipIf(!url)('trame du culte, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let type: ServiceType

  const ok = async <T>(who: Who, method: string, path: string, body?: unknown) => {
    const res = await api.call<T>(who, method, path, body)
    expect(res.status, res.text).toBeLessThan(300)
    return res.data
  }
  const newPlan = (date = inDays(7)) => ok<Plan>('admin', 'POST', '/plans', { serviceTypeId: type.id, title: RUN, date })
  const ofRole = (plan: Plan, role: string) => plan.items.filter((it) => it.role === role)

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    const template = await ok<TemplateItem[]>('admin', 'GET', '/service-types/sabbath-template')
    type = await ok<ServiceType>('admin', 'POST', '/service-types', { name: RUN, defaultTime: '09:30', defaultWeekday: 6, category: 'culte', template })
  })
  afterAll(async () => {
    await api.prisma.plan.deleteMany({ where: { title: RUN } })
    await api.prisma.serviceType.deleteMany({ where: { name: RUN } })
    await api.stop()
  })

  it('un nouveau culte reprend toute la trame : durées, postures et rôles', async () => {
    const plan = await newPlan()
    expect(plan.items.map(({ kind, title, durationMin, posture, role }) => ({ kind, title, durationMin, posture, role }))).toEqual(
      type.template.map(({ kind, title, durationMin, posture, role }) => ({ kind, title, durationMin, posture, role })),
    )
    expect(plan.items.filter((it) => it.kind === 'header').map((it) => it.title)).toContain('Temps de repentance')
  })

  it('un rôle se remplit une fois pour toutes ses lignes, sans toucher une ligne confiée à quelqu’un d’autre', async () => {
    const plan = await newPlan()
    const songs = ofRole(plan, 'Chantres')
    expect(songs.length).toBeGreaterThan(5)
    await ok('admin', 'PATCH', `/plans/${plan.id}/items/${songs[0].id}`, { leadName: 'Un invité', previous: { leadName: null } })

    const body = { roles: [{ role: 'Chantres', personId: api.ids.member, previous: {} }, { role: 'Prédicateur', leadName: 'Pasteur invité', previous: {} }] }
    const filled = await ok<Plan>('admin', 'PATCH', `/plans/${plan.id}/roles`, body)
    const [first, ...others] = ofRole(filled, 'Chantres')
    expect(first).toMatchObject({ leadName: 'Un invité' })
    expect(first.personId).toBeUndefined()
    expect(new Set(others.map((it) => it.personId))).toEqual(new Set([api.ids.member]))
    expect(new Set(ofRole(filled, 'Prédicateur').map((it) => it.leadName))).toEqual(new Set(['Pasteur invité']))

    // Sent again: nothing changes. From a form opened before: refused, all of it.
    expect((await ok<Plan>('admin', 'PATCH', `/plans/${plan.id}/roles`, body)).items).toEqual(filled.items)
    const late = await api.call('admin', 'PATCH', `/plans/${plan.id}/roles`, { roles: [{ role: 'Musiciens', leadName: 'X', previous: {} }, { role: 'Prédicateur', leadName: 'X', previous: {} }] })
    expect(late.status).toBe(409)
    expect((await ok<Plan>('admin', 'PATCH', `/plans/${plan.id}/roles`, body)).items).toEqual(filled.items)
  })

  it('un membre prépare le moment qui lui est confié, et seulement celui-là', async () => {
    const plan = await newPlan()
    const [story] = ofRole(plan, 'Histoire des enfants')
    const [message] = ofRole(plan, 'Prédicateur')
    await ok('admin', 'PATCH', `/plans/${plan.id}/roles`, { roles: [{ role: 'Histoire des enfants', personId: api.ids.member, previous: {} }] })

    const part = { needs: ['handheldMic'], technicalNotes: 'Deux micros', media: [{ label: 'Vidéo', url: 'https://exemple.org/v' }, { label: 'Clé USB' }], description: 'Le bon berger' }
    const saved = await ok<Plan>('member', 'PATCH', `/plans/${plan.id}/items/${story.id}/part`, { ...part, previous: { needs: null, technicalNotes: null, media: null, description: null } })
    expect(saved.items.find((it) => it.id === story.id)).toMatchObject({ ...part, title: story.title, durationMin: story.durationMin })

    const refused = async (path: string, body: object, status: number) => expect((await api.call('member', 'PATCH', path, body)).status).toBe(status)
    await refused(`/plans/${plan.id}/items/${message.id}/part`, { technicalNotes: 'x' }, 403)
    await refused(`/plans/${plan.id}/items/${story.id}`, { title: 'x' }, 403)
    await refused(`/plans/${plan.id}/roles`, { roles: [{ role: 'Prédicateur', leadName: 'x', previous: {} }] }, 403)
    await refused(`/plans/${plan.id}/items/${story.id}/part`, { title: 'x' }, 400)
    await refused(`/plans/${plan.id}/items/${story.id}/part`, { technicalNotes: 'x', previous: { technicalNotes: null } }, 409)
    for (const bad of ['http://exemple.org/v', 'javascript:alert(1)']) await refused(`/plans/${plan.id}/items/${story.id}/part`, { media: [{ label: 'x', url: bad }] }, 400)
    await refused(`/plans/${plan.id}/items/${story.id}/part`, { needs: ['laser'] }, 400)

    const emptied = await ok<Plan>('member', 'PATCH', `/plans/${plan.id}/items/${story.id}/part`, { needs: null, media: null, technicalNotes: null, description: null })
    const item = emptied.items.find((it) => it.id === story.id)!
    for (const field of ['needs', 'media', 'technicalNotes', 'description'] as const) expect(item[field]).toBeUndefined()
  })

  it('une fois le culte commencé, le membre ne change plus rien', async () => {
    const plan = await newPlan(inDays(-1))
    const [story] = ofRole(plan, 'Histoire des enfants')
    await ok('admin', 'PATCH', `/plans/${plan.id}/roles`, { roles: [{ role: 'Histoire des enfants', personId: api.ids.member, previous: {} }] })
    expect((await api.call('member', 'PATCH', `/plans/${plan.id}/items/${story.id}/part`, { technicalNotes: 'x' })).status).toBe(400)
    await ok('admin', 'PATCH', `/plans/${plan.id}/items/${story.id}/part`, { technicalNotes: 'x' })
  })
})
