/** Portail des demandes privées par les routes et une vraie base, avec des destinataires fictifs. */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { DepartmentPart, DepartmentRequest, RequestDecision, RequestDesk, RequestSettings, RequestSubmission } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { DepartmentRequestSettings, Prisma } from '../generated/prisma/client'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-demandes-${randomUUID().slice(0, 8)}`
const PATH = '/department-requests'
const SETTINGS = `${PATH}/settings`
const ROOM = `${RUN}-salle`
const TECH = `${RUN}-technique`
const COM = `${RUN}-communication`
const PRIVATE = `${RUN}-prive`
const MEETING = `${RUN}-rencontre`
const HIDDEN = `${RUN}-cache`
const sent: string[] = []
const newId = () => {
  const id = randomUUID()
  sent.push(id)
  return id
}

describe.skipIf(!url)('demandes aux départements, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let before: DepartmentRequestSettings | null
  let config: RequestSettings
  let author: string
  let salle: { id: string; token: string }
  let technique: { id: string; token: string }
  let communication: { id: string; token: string }
  let nouveau: { id: string; token: string }
  let autreAdmin: { id: string; token: string }
  let invite: string

  const newAccount = async (name: string, role: 'member' | 'admin' = 'member') => {
    const personId = await api.newPerson(name)
    const token = await api.signIn(personId, role)
    const { id } = await api.prisma.user.findUniqueOrThrow({ where: { personId } })
    return { id, token }
  }

  const getSettings = () => api.call<RequestSettings>('admin', 'GET', SETTINGS)
  const update = (settings: RequestSettings) => api.call<RequestSettings>('admin', 'PUT', SETTINGS, settings)
  const save = async (settings: RequestSettings) => {
    const result = await update(settings)
    expect(result.status, result.text).toBe(200)
    config = result.data
  }
  const getDesk = (token?: string) => token ? api.callAs<RequestDesk>(token, 'GET', PATH) : api.call<RequestDesk>('member', 'GET', PATH)
  const submit = (body: RequestSubmission) => api.call<DepartmentRequest>('member', 'POST', PATH, body)
  const decision = (id: string, body: RequestDecision, token?: string) => token
    ? api.callAs<DepartmentPart>(token, 'POST', `${PATH}/parts/${id}/decision`, body)
    : api.call<DepartmentPart>('member', 'POST', `${PATH}/parts/${id}/decision`, body)
  const request = (): RequestSubmission => ({
    id: newId(), revision: config.revision, circuitId: MEETING, title: `${RUN} Test`, eventDate: '2030-06-05',
    parts: [{ departmentId: ROOM, answers: ['SECRET-SALLE'] }, { departmentId: COM, answers: ['SECRET-COM'] }],
  })
  const reviseRecipients = (departmentId: string, recipientIds: string[]): RequestSettings => ({
    ...config, departments: config.departments.map((d) => d.id === departmentId ? { ...d, recipientIds } : d),
  })

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    before = await api.prisma.departmentRequestSettings.findUnique({ where: { id: 1 } })
    author = (await api.prisma.user.findUniqueOrThrow({ where: { personId: api.ids.member } })).id
    salle = await newAccount('Salle')
    technique = await newAccount('Technique')
    communication = await newAccount('Communication', 'admin')
    nouveau = await newAccount('Autre membre')
    autreAdmin = await newAccount('Autre admin', 'admin')
    invite = (await api.prisma.user.create({ data: { email: `${RUN}-invite@exemple.fr`, personId: await api.newPerson('Invité') } })).id
    const initial = (await getSettings()).data
    await save({
      ...initial,
      departments: [...initial.departments,
        { id: ROOM, name: `${RUN} Salle`, recipientIds: [author, salle.id] },
        { id: TECH, name: `${RUN} Technique`, recipientIds: [technique.id] },
        { id: COM, name: `${RUN} Communication`, recipientIds: [communication.id] },
        { id: PRIVATE, name: `${RUN} Privé`, recipientIds: [] },
      ],
      circuits: [...initial.circuits,
        { id: MEETING, name: `${RUN} Rencontre`, description: 'Un exemple', enabled: true, steps: [
          { departmentId: ROOM, questions: ['Quand ?'], optional: false, requires: [] },
          { departmentId: TECH, questions: ['Quel équipement ?'], optional: true, requires: [] },
          { departmentId: COM, questions: ['Quel texte ?'], optional: true, requires: [ROOM, TECH] },
        ] },
        { id: HIDDEN, name: `${RUN} Privé`, description: 'Brouillon', enabled: false, steps: [
          { departmentId: PRIVATE, questions: ['Question privée'], optional: false, requires: [] },
        ] },
      ],
    })
  })

  afterAll(async () => {
    if (!api) return
    await api.prisma.creation.deleteMany({ where: { id: { in: sent } } })
    if (before) {
      const { revision, departments, circuits } = before
      const data = { revision, departments: departments as Prisma.InputJsonValue, circuits: circuits as Prisma.InputJsonValue }
      await api.prisma.departmentRequestSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data })
    } else await api.prisma.departmentRequestSettings.deleteMany({ where: { id: 1 } })
    await api.stop()
  })

  it('réglages réservés aux admins et concurrentiels : aucun identifiant de compte ni brouillon au portail', async () => {
    expect((await api.call('member', 'GET', SETTINGS)).status).toBe(403)
    expect((await api.call('member', 'PUT', SETTINGS, config)).status).toBe(403)
    const delegated = await api.prisma.accessRole.create({ data: { name: RUN, permissions: ['people', 'announcements', 'events'], users: { connect: { id: nouveau.id } } } })
    try {
      expect((await api.callAs(nouveau.token, 'GET', SETTINGS)).status).toBe(403)
      expect((await api.callAs(nouveau.token, 'PUT', SETTINGS, config)).status).toBe(403)
    } finally { await api.prisma.accessRole.delete({ where: { id: delegated.id } }) }

    const desk = await getDesk()
    expect(desk.status, desk.text).toBe(200)
    expect(desk.data.circuits.some((c) => c.id === HIDDEN)).toBe(false)
    expect(desk.data.departments.some((d) => d.id === PRIVATE)).toBe(false)
    expect(desk.data.departments.find((d) => d.id === ROOM)?.recipients).toEqual([`Salle ${RUN}`])
    expect(desk.text).not.toContain('recipientIds')
    for (const id of [author, salle.id, communication.id]) expect(desk.text).not.toContain(id)
    expect(desk.text).not.toContain('@exemple.fr')
    expect((await getDesk(salle.token)).data.receives).toBe(true)
    expect((await getDesk(autreAdmin.token)).data.receives).toBe(false)
    expect((await update(reviseRecipients(COM, [invite]))).status).toBe(400)

    const old = config
    const choices = [
      { ...old, circuits: old.circuits.map((c) => c.id === MEETING ? { ...c, description: 'A' } : c) },
      { ...old, circuits: old.circuits.map((c) => c.id === MEETING ? { ...c, description: 'B' } : c) },
    ]
    const results = await Promise.all(choices.map(update))
    expect(results.map((r) => r.status).sort()).toEqual([200, 409])
    config = results.find((r) => r.status === 200)!.data
    expect((await getSettings()).data).toEqual(config)
  })

  it('un seul envoi, cloisonnement des volets, aucun accès implicite admin, aucun contenu publié', async () => {
    const body = request()
    expect((await submit({ ...body, revision: config.revision - 1 })).status).toBe(409)
    const replies = await Promise.all(Array.from({ length: 5 }, () => submit(body)))
    expect(replies[0].status, replies[0].text).toBe(201)
    for (const reply of replies) expect(reply).toEqual(replies[0])
    expect((await submit(body))).toEqual(replies[0])
    expect((await api.callAs(autreAdmin.token, 'POST', PATH, body)).status).toBe(409)
    expect(await api.prisma.departmentRequest.count({ where: { id: body.id } })).toBe(1)
    expect(await api.prisma.creation.count({ where: { id: body.id, kind: 'departmentRequest' } })).toBe(1)
    const [room, com] = replies[0].data.parts
    expect(replies[0].data.parts.map((p) => p.departmentId)).toEqual([ROOM, COM])
    expect(com.blocked).toBe(true)

    const mine = await getDesk()
    expect(mine.data.mine.find((r) => r.id === body.id)).toEqual(replies[0].data)
    expect(mine.data.inbox.some((p) => p.id === room.id)).toBe(false)
    const forRoom = await getDesk(salle.token)
    expect(forRoom.data.inbox.find((p) => p.id === room.id)).toMatchObject({ answers: ['SECRET-SALLE'], history: [{ action: 'submit', text: '' }], authorName: `member ${RUN}` })
    expect(forRoom.text).not.toContain('SECRET-COM')
    expect(forRoom.text).not.toContain(com.id)
    expect(forRoom.text).not.toContain('recipientIds')
    expect(forRoom.text).not.toContain('@exemple.fr')
    const forCom = await getDesk(communication.token)
    expect(forCom.data.inbox.find((p) => p.id === com.id)).toMatchObject({ answers: ['SECRET-COM'], blocked: true })
    expect(forCom.text).not.toContain('SECRET-SALLE')
    expect(forCom.text).not.toContain(room.id)
    for (const token of [technique.token, autreAdmin.token, nouveau.token]) {
      const stranger = await getDesk(token)
      expect(stranger.text).not.toContain('SECRET-SALLE')
      expect(stranger.text).not.toContain('SECRET-COM')
      expect(stranger.text).not.toContain(body.id)
      expect((await decision(room.id, { revision: 0, action: 'accept', text: '' }, token)).status).toBe(404)
      expect((await api.callAs(token, 'POST', `${PATH}/${body.id}/withdraw`)).status).toBe(404)
    }
    expect((await decision(room.id, { revision: 0, action: 'accept', text: '' })).status).toBe(403)
    expect((await decision(com.id, { revision: 0, action: 'accept', text: '' }, communication.token)).status).toBe(409)
    expect(await api.prisma.calendarEvent.count({ where: { title: body.title } })).toBe(0)
    expect(await api.prisma.announcement.count({ where: { title: body.title } })).toBe(0)
    expect(await api.prisma.journalEntry.count({ where: { objectId: { in: [body.id, room.id, com.id] } } })).toBe(0)

    // The dependency can still ask a question while blocked, and only its recipient sees the reply.
    expect((await decision(com.id, { revision: 0, action: 'clarify', text: 'Quel support ?' }, communication.token)).data.state).toBe('clarify')
    expect((await decision(com.id, { revision: 1, action: 'reply', text: 'REPONSE-PRIVEE' }, communication.token)).status).toBe(403)
    expect((await decision(com.id, { revision: 1, action: 'reply', text: 'REPONSE-PRIVEE' })).data.state).toBe('pending')
    expect((await getDesk(salle.token)).text).not.toContain('REPONSE-PRIVEE')
    expect((await getDesk(communication.token)).text).toContain('REPONSE-PRIVEE')

    const personal = await api.call('member', 'GET', '/me/data')
    expect(personal.status).toBe(200)
    expect(personal.text).toContain('REPONSE-PRIVEE')
    expect(personal.text).not.toContain('recipientIds')
    const adminExport = await api.call('admin', 'GET', `/people/${api.ids.member}/data`)
    expect(adminExport.status).toBe(200)
    expect(adminExport.text).not.toContain('REPONSE-PRIVEE')
    expect(adminExport.text).not.toContain('SECRET-SALLE')

    const concurrent = await Promise.all([
      decision(room.id, { revision: 0, action: 'accept', text: '' }, salle.token),
      decision(room.id, { revision: 0, action: 'clarify', text: 'Question' }, salle.token),
    ])
    expect(concurrent.map((r) => r.status).sort()).toEqual([200, 409])
    if (concurrent[1].status === 200) {
      expect((await decision(room.id, { revision: 1, action: 'reply', text: 'Oui' })).status).toBe(200)
      expect((await decision(room.id, { revision: 2, action: 'accept', text: '' }, salle.token)).status).toBe(200)
    }
    expect((await decision(com.id, { revision: 2, action: 'accept', text: '' }, communication.token)).status).toBe(200)
    const withdrawn = await api.call<DepartmentRequest>('member', 'POST', `${PATH}/${body.id}/withdraw`)
    expect(withdrawn.status).toBe(200)
    expect(withdrawn.data.parts.every((p) => p.state === 'withdrawn' && p.history.at(-1)?.action === 'withdraw')).toBe(true)
    expect((await api.call<DepartmentRequest>('member', 'POST', `${PATH}/${body.id}/withdraw`)).data).toEqual(withdrawn.data)
    expect((await decision(com.id, { revision: 4, action: 'accept', text: '' }, communication.token)).status).toBe(409)
  })

  it('comptes absents ou modifiés : jamais de transfert de demande ancienne, réaffectation seulement aux nouveaux envois', async () => {
    const first = await submit(request())
    expect(first.status, first.text).toBe(201)
    const roomId = first.data.parts[0].id

    await save(reviseRecipients(ROOM, [author, nouveau.id]))
    expect((await getDesk(salle.token)).data.inbox.some((p) => p.id === roomId)).toBe(false)
    expect((await getDesk(nouveau.token)).data.inbox.some((p) => p.id === roomId)).toBe(false)
    expect((await decision(roomId, { revision: 0, action: 'accept', text: '' }, nouveau.token)).status).toBe(404)
    await save(reviseRecipients(ROOM, [author, salle.id]))
    expect((await getDesk(salle.token)).data.inbox.some((p) => p.id === roomId)).toBe(false)
    expect((await decision(roomId, { revision: 0, action: 'accept', text: '' }, salle.token)).status).toBe(404)

    const next = await submit(request())
    expect(next.status, next.text).toBe(201)
    expect((await getDesk(salle.token)).data.inbox.some((p) => p.id === next.data.parts[0].id)).toBe(true)
    await api.prisma.user.delete({ where: { id: salle.id } })
    const current = await getDesk()
    expect(current.data.mine.find((r) => r.id === next.data.id)?.parts[0].unassigned).toBe(true)
    expect(current.data.departments.find((d) => d.id === ROOM)?.recipients).toEqual([])
    expect((await submit(request())).status).toBe(409)
    await save(reviseRecipients(ROOM, [author]))
    expect((await submit(request())).status).toBe(409)

    // Authors keep their old data even if no recipient remains. Removing their account removes it.
    expect((await getDesk()).data.mine.map((r) => r.id)).toContain(first.data.id)
    await api.prisma.user.delete({ where: { id: author } })
    expect(await api.prisma.departmentRequest.count({ where: { id: first.data.id } })).toBe(0)
    expect(await api.prisma.departmentRequestPart.count({ where: { requestId: first.data.id } })).toBe(0)
  })
})
