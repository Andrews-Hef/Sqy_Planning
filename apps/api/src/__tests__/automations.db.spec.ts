/**
 * Automatisations, par les vraies routes : quelle tâche naît de quoi, une seule fois, et rien quand l'écriture est refusée.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run automations.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { Automation, BootstrapData, Form, Person } from '@rassemble/shared'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { dueDate } from '../automations/rules'
import { today } from '../calendar/rules'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`

it('date limite : en jours du calendrier, ou aucune', () => {
  expect(dueDate('2027-02-27', 3)).toEqual(new Date('2027-03-02'))
  expect(dueDate('2027-02-27', 0)).toEqual(new Date('2027-02-27'))
  expect(dueDate('2027-02-27', null)).toBeNull()
})

describe.skipIf(!url)('automatisations, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>

  const rule = async (input: object) => {
    const res = await api.call<Automation>('admin', 'POST', '/automations', { title: `${RUN} contacter`, ...input })
    expect(res.status, res.text).toBe(201)
    return res.data
  }
  const person = (status: string, id: string = randomUUID()) => ({ id, firstName: 'Test', lastName: RUN, gender: 'F', status, email: '', phone: '', address: '', city: '', tags: [], joinedAt: '2026-01-01' })
  const arrive = async (status: string, id?: string) => {
    const res = await api.call<Person>('admin', 'POST', '/people', person(status, id))
    expect(res.status, res.text).toBe(201)
    return res.data
  }
  const tasks = (personId: string) => api.prisma.task.findMany({ where: { personId, title: { contains: RUN } }, orderBy: { createdAt: 'asc' } })

  beforeAll(async () => {
    api = await startApi(url!, RUN)
  })
  afterEach(async () => {
    await api.prisma.automation.deleteMany({ where: { title: { contains: RUN } } })
    await api.prisma.task.deleteMany({ where: { title: { contains: RUN } } })
  })
  afterAll(() => api.stop())

  it('un visiteur ajouté crée une tâche, une seule même si l’envoi est répété', async () => {
    const { id: assigneeId } = await api.prisma.user.findUniqueOrThrow({ where: { personId: api.ids.admin } })
    await rule({ trigger: 'newVisitor', days: 3, assigneeId })
    const id = randomUUID()
    await arrive('visiteur', id)
    await arrive('visiteur', id)
    expect(await tasks(id)).toMatchObject([{ title: `${RUN} contacter`, assigneeId, dueDate: dueDate(today(), 3), doneAt: null }])
    expect(await tasks((await arrive('participant')).id)).toEqual([])
  })

  it('en pause, rien ; l’import non plus', async () => {
    const { id } = await rule({ trigger: 'newVisitor' })
    expect(await api.call<Automation>('admin', 'PATCH', `/automations/${id}`, { active: false, previous: { active: true } })).toMatchObject({ status: 200, data: { active: false } })
    expect(await tasks((await arrive('visiteur')).id)).toEqual([])
    await api.call('admin', 'PATCH', `/automations/${id}`, { active: true })

    const file = Buffer.from(`Prénom;Nom;Statut\nImport;${RUN};Visiteur\n`).toString('base64')
    const res = await api.call('admin', 'POST', '/people/import', { id: randomUUID(), file, mapping: { firstName: 0, lastName: 1, status: 2 }, includeDuplicates: [2] })
    expect(res.status, res.text).toBeLessThan(300)
    const imported = await api.prisma.person.findFirstOrThrow({ where: { firstName: 'Import', lastName: RUN } })
    expect(imported.status).toBe('visiteur')
    expect(await tasks(imported.id)).toEqual([])
  })

  it('un nouveau membre : au changement de statut seulement, et pas deux fois la même tâche en cours', async () => {
    await rule({ trigger: 'newMember', title: `${RUN} accueillir` })
    const { id } = await arrive('visiteur')
    const become = (status: string) => api.call('admin', 'PATCH', `/people/${id}`, { status })
    await become('membre')
    await api.call('admin', 'PATCH', `/people/${id}`, { city: 'Lyon' })
    await become('participant')
    await become('membre')
    expect(await tasks(id)).toHaveLength(1)
    await api.prisma.task.updateMany({ where: { personId: id }, data: { doneAt: new Date() } })
    await become('participant')
    await become('membre')
    expect(await tasks(id)).toHaveLength(2)
  })

  it('une première réponse au formulaire choisi, pas à un autre ; le formulaire supprimé emporte la règle', async () => {
    const newForm = async () => {
      const { data } = await api.call<Form>('admin', 'POST', '/forms', { title: RUN, questions: [{ title: 'Q', type: 'text', required: false }] })
      await api.call('admin', 'POST', `/forms/${data.id}/open`)
      return data
    }
    const [followed, other] = [await newForm(), await newForm()]
    try {
      const { id } = await rule({ trigger: 'formResponse', formId: followed.id, title: `${RUN} lire` })
      const answer = (form: Form) => api.call('member', 'PUT', `/forms/${form.id}/response`, { revision: form.revision, answers: [{ questionId: form.questions[0].id, value: 'x' }] })
      for (const form of [other, followed, followed]) expect((await answer(form)).status).toBe(200)
      expect(await tasks(api.ids.member)).toMatchObject([{ title: `${RUN} lire`, dueDate: null, assigneeId: null }])
      await api.prisma.form.delete({ where: { id: followed.id } })
      expect(await api.prisma.automation.count({ where: { id } })).toBe(0)
    } finally {
      await api.prisma.form.deleteMany({ where: { title: RUN } })
    }
  })

  it('refuse une règle bancale ; seuls les administrateurs les voient', async () => {
    const send = (body: object) => api.call('admin', 'POST', '/automations', { title: RUN, ...body })
    expect((await send({ trigger: 'formResponse' })).status).toBe(400)
    expect((await send({ trigger: 'newVisitor', formId: 'x' })).status).toBe(400)
    expect(await send({ trigger: 'formResponse', formId: randomUUID() })).toMatchObject({ status: 400, text: expect.stringContaining('le formulaire choisi n’existe plus') })
    const member = await api.prisma.user.findUniqueOrThrow({ where: { personId: api.ids.member } })
    expect((await send({ trigger: 'newVisitor', assigneeId: member.id })).status).toBe(400)
    const { id } = await rule({ trigger: 'newVisitor' })
    expect((await api.call<BootstrapData>('admin', 'GET', '/bootstrap')).data.automations).toContainEqual(expect.objectContaining({ id }))
    expect((await api.call<BootstrapData>('member', 'GET', '/bootstrap')).data).not.toHaveProperty('automations')
  })

  it('un compte qui n’est plus administrateur ne reçoit plus rien', async () => {
    const personId = await api.newPerson('Ancien')
    await api.signIn(personId, 'admin')
    const { id: assigneeId } = await api.prisma.user.findUniqueOrThrow({ where: { personId } })
    const { id } = await rule({ trigger: 'newVisitor', assigneeId })
    expect((await api.call('admin', 'PATCH', `/accounts/${assigneeId}`, { role: 'member' })).status).toBe(200)
    expect(await api.prisma.automation.findUnique({ where: { id } })).toMatchObject({ assigneeId: null, active: true })
  })
})
