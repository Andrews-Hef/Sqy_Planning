/**
 * Parcours contre une vraie base : droits, étapes retirées, écritures au même instant, fusion.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run pathways.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { BootstrapData, FormLossRefusal, Pathway, PathwayFollowUp } from '@rassemble/shared'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { PrismaService } from '../prisma/prisma.service'
import { startApi, type Who } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const ROUNDS = 10
const KEEP = { firstName: 'kept', lastName: 'kept', gender: 'kept', email: 'kept', phone: 'kept', address: 'kept', city: 'kept', birthdate: 'kept', status: 'kept', joinedAt: 'kept', tags: 'kept', notes: 'kept' }

describe.skipIf(!url)('parcours, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let prisma: PrismaService
  let count = 0
  const call = <T = unknown>(who: Who, method: string, path: string, body?: unknown) => api.call<T>(who, method, path, body)
  const admin = <T = PathwayFollowUp>(method: string, path: string, body?: unknown) => call<T>('admin', method, path, body)

  async function create(names = ['ETAPE-UN', 'ETAPE-DEUX', 'ETAPE-TROIS']) {
    const { status, data } = await admin<Pathway>('POST', '/pathways', { name: `${RUN} ${++count}`, steps: names.map((name) => ({ name, days: 7 })) })
    expect(status).toBe(201)
    return data
  }
  const place = (pathway: Pathway, personId: string, more: object = {}) => admin('POST', `/pathways/${pathway.id}/follow-ups`, { personId, ...more })
  async function placed(pathway: Pathway, more: object = {}) {
    const { status, data } = await place(pathway, await api.newPerson(), more)
    expect(status).toBe(201)
    return data
  }
  const move = (f: PathwayFollowUp, from: number, to: number, { steps }: Pathway) => admin('POST', `/pathway-follow-ups/${f.id}/move`, { fromStepId: steps[from].id, stepId: steps[to].id })
  const end = (f: PathwayFollowUp, outcome = 'completed') => admin('POST', `/pathway-follow-ups/${f.id}/end`, { outcome })
  const resume = (f: PathwayFollowUp) => admin('POST', `/pathway-follow-ups/${f.id}/resume`)
  const read = (f: { id: string }) => prisma.pathwayFollowUp.findUniqueOrThrow({ where: { id: f.id }, include: { events: { orderBy: { id: 'asc' } } } })
  const statuses = async (...calls: Promise<{ status: number; text: string }>[]) => {
    const results = await Promise.all(calls)
    // The filters answer a deadlock with a 409 of their own: it must never be one of those expected here.
    for (const { status, text } of results) {
      expect(status, text).toBeLessThan(500)
      expect(text).not.toMatch(/Réessayez/)
    }
    return results.map((r) => r.status).sort()
  }

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    prisma = api.prisma
  })
  afterEach(() => prisma.pathway.deleteMany({ where: { name: { startsWith: RUN } } }))
  afterAll(() => api.stop())

  it('un membre n’y a pas accès, ne reçoit rien, et retrouve son parcours dans ses données', async () => {
    const pathway = await create()
    const { data: f } = await place(pathway, api.ids.member)
    for (const [method, path, body] of [
      ['POST', '/pathways', { name: 'X', steps: [{ name: 'Y' }] }],
      ['PATCH', `/pathways/${pathway.id}`, { name: 'X' }],
      ['DELETE', `/pathways/${pathway.id}`, undefined],
      ['POST', `/pathways/${pathway.id}/follow-ups`, { personId: api.ids.member }],
      ['PATCH', `/pathway-follow-ups/${f.id}`, { assigneeId: null }],
      ['POST', `/pathway-follow-ups/${f.id}/move`, { fromStepId: pathway.steps[0].id, stepId: pathway.steps[1].id }],
      ['POST', `/pathway-follow-ups/${f.id}/end`, { outcome: 'stopped' }],
      ['POST', `/pathway-follow-ups/${f.id}/resume`, undefined],
    ] as const)
      expect((await call('member', method, path, body)).status, path).toBe(403)

    const seen = await call<BootstrapData>('member', 'GET', '/bootstrap')
    expect(seen.data).not.toHaveProperty('pathways')
    expect(seen.data).not.toHaveProperty('pathwayFollowUps')
    expect(seen.text).not.toMatch(/ETAPE-/)
    expect((await call<BootstrapData>('admin', 'GET', '/bootstrap')).data.pathwayFollowUps).toContainEqual(f)
    const mine = await call('member', 'GET', '/me/data')
    expect(mine.status).toBe(200)
    expect(mine.text).toContain('ETAPE-UN')
  })

  it('le journal dit qui entre et sort, sans nom d’étape', async () => {
    // No line of an earlier test comes after these ones.
    await api.journalWritten()
    const pathway = await create()
    const f = await placed(pathway)
    await move(f, 0, 1, pathway)
    await end(f)
    const { id: authorId } = await prisma.user.findFirstOrThrow({ where: { personId: api.ids.admin } })
    await api.journalWritten()
    expect((await prisma.journalEntry.findMany({ where: { authorId }, orderBy: { id: 'desc' }, take: 4 })).map((l) => `${l.action} ${l.type}`).sort()).toEqual(['create pathway', 'create pathwayEntry', 'update pathwayExit', 'update pathwayFollowUp'])
    expect(JSON.stringify(await prisma.journalEntry.findMany({ where: { authorId } }))).not.toMatch(/ETAPE-/)
  })

  it('garde les dates de chaque étape, puis de la fin, et reprend au même endroit', async () => {
    const pathway = await create()
    const f = await placed(pathway)
    expect((await move(f, 0, 1, pathway)).status).toBe(200)
    expect((await end(f, 'stopped')).data).toMatchObject({ outcome: 'stopped', stepId: pathway.steps[1].id })
    expect((await end(f)).status).toBe(409)
    expect((await move(f, 1, 2, pathway)).status).toBe(409)
    const again = await resume(f)
    expect(again.data).toMatchObject({ stepId: pathway.steps[1].id })
    expect(again.data).not.toHaveProperty('outcome')
    expect(again.data.events.map((e) => e.kind)).toEqual(['entered', 'entered', 'stopped', 'entered'])
  })

  it('une seule étape avancée par deux clics au même instant', async () => {
    const pathway = await create()
    for (let i = 0; i < ROUNDS; i++) {
      const f = await placed(pathway)
      expect(await statuses(move(f, 0, 1, pathway), move(f, 0, 1, pathway))).toEqual([200, 200])
      expect(await read(f)).toMatchObject({ stepId: pathway.steps[1].id, events: [{ kind: 'entered' }, { kind: 'entered' }] })
    }
  })

  it('un seul suivi en cours, même placé ou repris deux fois au même instant', async () => {
    const pathway = await create()
    for (let i = 0; i < ROUNDS; i++) {
      const personId = await api.newPerson()
      expect(await statuses(place(pathway, personId), place(pathway, personId))).toEqual([201, 409])
      const f = await prisma.pathwayFollowUp.findFirstOrThrow({ where: { pathwayId: pathway.id, personId } })
      const over = { ...f, events: [] } as unknown as PathwayFollowUp
      expect(await statuses(end(over), end(over, 'stopped'))).toEqual([200, 409])
      expect((await read(f)).events).toHaveLength(2)
      expect(await statuses(resume(over), place(pathway, personId))).toSatisfy((s: number[]) => s[1] === 409 && s[0] < 300)
      expect(await prisma.pathwayFollowUp.count({ where: { pathwayId: pathway.id, personId, active: true } })).toBe(1)
    }
  })

  it('refuse de retirer une étape occupée, ou déplace ces personnes avec une nouvelle date', async () => {
    const pathway = await create()
    const [one, two, three] = pathway.steps
    const f = await placed(pathway, { stepId: two.id })
    const change = (removedSteps: object[], steps: object[] = [three, one]) => admin<Pathway & { message: string }>('PATCH', `/pathways/${pathway.id}`, { steps, removedSteps })
    expect((await change([])).status).toBe(409)
    const refused = await change([{ stepId: two.id }])
    expect(refused.status).toBe(409)
    expect(refused.data.message).toContain('« ETAPE-DEUX » (1 personne)')
    const newStep = { id: randomUUID(), name: 'ETAPE-NEUVE' }
    const done = await change([{ stepId: two.id, toStepId: newStep.id }], [three, newStep, one])
    expect(done.status).toBe(200)
    expect(done.data.steps.map((s) => s.id)).toEqual([three.id, newStep.id, one.id])
    const after = await read(f)
    expect(after).toMatchObject({ stepId: newStep.id, events: [{ stepId: null }, { stepId: newStep.id }] })
    expect(after.enteredAt.getTime()).toBeGreaterThan(new Date(f.enteredAt).getTime())
  })

  it('une étape retirée pendant que quelqu’un y avance : jamais une personne sans étape', async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const pathway = await create()
      const [one, two, three] = pathway.steps
      const f = await placed(pathway)
      await statuses(move(f, 0, 1, pathway), admin('PATCH', `/pathways/${pathway.id}`, { steps: [one, three], removedSteps: [{ stepId: two.id }] }), place(pathway, await api.newPerson(), { stepId: two.id }))
      expect(await prisma.pathwayFollowUp.count({ where: { pathwayId: pathway.id, active: true, stepId: null } })).toBe(0)
    }
  })

  it('ne supprime pas un parcours suivi, puis demande le nombre de suivis finis à effacer', async () => {
    const pathway = await create()
    const f = await placed(pathway)
    const remove = (loss = '') => admin<FormLossRefusal>('DELETE', `/pathways/${pathway.id}${loss}`)
    expect((await remove('?confirmedLoss=1')).data).toMatchObject({ message: expect.stringContaining('1 personne suit encore') })
    await end(f)
    expect((await remove()).data).toMatchObject({ loss: 1 })
    expect((await remove('?confirmedLoss=2')).status).toBe(409)
    expect((await remove('?confirmedLoss=1')).status).toBe(204)
    expect(await prisma.pathwayFollowUp.count({ where: { id: f.id } })).toBe(0)
  })

  it('un responsable est un admin, et ne l’est plus dès qu’il perd ce rôle ou son compte', async () => {
    const pathway = await create()
    const member = await prisma.user.findFirstOrThrow({ where: { personId: api.ids.member } })
    expect((await place(pathway, await api.newPerson(), { assigneeId: member.id })).status).toBe(400)
    for (let i = 0; i < ROUNDS; i++) {
      const personId = await api.newPerson()
      await api.signIn(personId, 'admin')
      const { id } = await prisma.user.findFirstOrThrow({ where: { personId } })
      const f = await placed(pathway, { assigneeId: id })
      const other = await placed(pathway)
      await statuses(
        admin('PATCH', `/pathway-follow-ups/${other.id}`, { assigneeId: id }),
        i % 2 ? admin('PATCH', `/accounts/${id}`, { role: 'member' }) : admin('DELETE', `/accounts/${id}`),
        move(f, 0, 1, pathway),
      )
      expect(await prisma.pathwayFollowUp.count({ where: { assigneeId: id } })).toBe(0)
    }
  })

  it('fusion, suppression de fiche et suivi au même instant : aucun interblocage', async () => {
    const pathway = await create()
    for (let i = 0; i < ROUNDS; i++) {
      const [kept, absorbed] = [await placed(pathway), await placed(pathway)]
      const third = await placed(pathway)
      await statuses(
        admin('POST', `/people/${kept.personId}/merge`, { absorbedId: absorbed.personId, choices: KEEP }),
        move(absorbed, 0, 1, pathway),
        move(kept, 0, 1, pathway),
        admin('DELETE', `/people/${third.personId}`),
        end(third),
        admin('PATCH', `/pathways/${pathway.id}`, { name: `${RUN} fusion ${i}` }),
      )
      expect(await prisma.pathwayFollowUp.count({ where: { personId: absorbed.personId } })).toBe(0)
      expect(await prisma.pathwayFollowUp.count({ where: { personId: kept.personId, active: true } })).toBe(1)
      expect(await prisma.pathwayFollowUp.count({ where: { personId: kept.personId } })).toBe(2)
      expect(await prisma.pathwayFollowUp.count({ where: { personId: third.personId } })).toBe(0)
    }
  })
})
