/** Portail des demandes privées par les routes et une vraie base, avec des destinataires fictifs. */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { AssignedPart, DepartmentPart, DepartmentRequest, PastRequests, RequestDecision, RequestDesk, RequestSettings, RequestSettingsUpdate, RequestState, RequestSubmission } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { DepartmentRequestSettings, Prisma } from '../generated/prisma/client'
import { today } from '../calendar/rules'
import { RealtimeGateway } from '../realtime/realtime.gateway'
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
  /** What the settings screen sends: only what differs from `base`. */
  const changes = (next: RequestSettings, base: RequestSettings): RequestSettingsUpdate => {
    const edited = <T extends { id: string }>(now: T[], then: T[]) => now.filter((x) => JSON.stringify(x) !== JSON.stringify(then.find((t) => t.id === x.id)))
    const removed = (now: { id: string }[], then: { id: string; revision?: number }[]) => then.filter((x) => !now.some((n) => n.id === x.id)).map(({ id, revision }) => ({ id, revision: revision! }))
    return {
      departments: edited(next.departments, base.departments), circuits: edited(next.circuits, base.circuits),
      removedDepartments: removed(next.departments, base.departments), removedCircuits: removed(next.circuits, base.circuits),
    }
  }
  const update = (settings: RequestSettings, confirmedLoss?: number, base = config) =>
    api.call<RequestSettings & { loss?: number; message?: string }>('admin', 'PATCH', `${SETTINGS}${confirmedLoss === undefined ? '' : `?confirmedLoss=${confirmedLoss}`}`, changes(settings, base))
  const save = async (settings: RequestSettings, confirmedLoss?: number, base = config) => {
    const result = await update(settings, confirmedLoss, base)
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
    const next: RequestSettings = {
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
    }
    await save(next, undefined, initial)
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
    expect((await api.call('member', 'PATCH', SETTINGS, changes(config, config))).status).toBe(403)
    const delegated = await api.prisma.accessRole.create({ data: { name: RUN, permissions: ['people', 'announcements', 'events'], users: { connect: { id: nouveau.id } } } })
    try {
      expect((await api.callAs(nouveau.token, 'GET', SETTINGS)).status).toBe(403)
      expect((await api.callAs(nouveau.token, 'PATCH', SETTINGS, changes(config, config))).status).toBe(403)
    } finally { await api.prisma.accessRole.delete({ where: { id: delegated.id } }) }

    const desk = await getDesk()
    expect(desk.status, desk.text).toBe(200)
    expect(desk.data.circuits.some((c) => c.id === HIDDEN)).toBe(false)
    expect(desk.data.departments.some((d) => d.id === PRIVATE)).toBe(false)
    expect(desk.data.departments.find((d) => d.id === ROOM)?.recipients).toEqual([`Salle ${RUN}`])
    expect(desk.text).not.toContain('recipientIds')
    for (const id of [author, salle.id, communication.id]) expect(desk.text).not.toContain(id)
    expect(desk.text).not.toContain('@exemple.fr')
    expect((await getDesk(salle.token)).data.receives).toEqual([{ id: ROOM, name: `${RUN} Salle` }])
    expect((await getDesk(autreAdmin.token)).data.receives).toEqual([])
    expect((await update(reviseRecipients(COM, [invite]))).status).toBe(400)

    const old = config
    const choices = [
      { ...old, circuits: old.circuits.map((c) => c.id === MEETING ? { ...c, description: 'A' } : c) },
      { ...old, circuits: old.circuits.map((c) => c.id === MEETING ? { ...c, description: 'B' } : c) },
    ]
    const results = await Promise.all(choices.map((c) => update(c)))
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

  /** Straight into the database: as many as needed, without the limit of open requests. */
  const seed = (n: number, state: RequestState, eventDate?: string, createdAt = new Date('2026-01-05T08:00:00Z')) =>
    api.prisma.$transaction(Array.from({ length: n }, (_, i) => api.prisma.departmentRequest.create({
      data: {
        id: randomUUID(), authorId: author, circuitName: 'Rencontre', title: `${RUN} ${state} ${i}`, createdAt, eventDate: eventDate ? new Date(eventDate) : null,
        parts: { create: [{ position: 0, departmentId: ROOM, departmentName: 'Salle', recipientIds: [salle.id], questions: ['Quand ?'], answers: ['SECRET-SALLE'], requires: [], state, history: [{ at: createdAt.toISOString(), action: 'submit', text: '' }] }] },
      },
      include: { parts: true },
    })))
  const clear = () => api.prisma.departmentRequest.deleteMany({ where: { authorId: author } })

  it('20 demandes ouvertes au plus, même envoyées ensemble ; un renvoi n’est pas une demande de plus', async () => {
    await clear()
    await seed(19, 'pending')
    await seed(3, 'rejected')
    const [a, b] = [request(), request()]
    const answers = await Promise.all([submit(a), submit(b)])
    expect(answers.map((r) => r.status).sort()).toEqual([201, 409])
    expect(answers.find((r) => r.status === 409)!.text).toContain('Vous avez déjà 20 demandes en cours.')
    const first = answers.find((r) => r.status === 201)!
    expect(await submit(first === answers[0] ? a : b)).toEqual(first)
    const again = first === answers[0] ? b : a
    expect((await submit(again)).status).toBe(409)
    expect((await api.call('member', 'POST', `${PATH}/${first.data.id}/withdraw`)).status).toBe(200)
    expect((await submit(again)).status).toBe(201)
    await clear()
  })

  it('la page ne reçoit que ce qui est ouvert ou accepté pour aujourd’hui et après ; le reste par pages, à ceux qui y ont droit', async () => {
    await clear()
    const day = today()
    const [old] = await seed(1, 'accepted', '2026-01-08', new Date('2026-01-01T08:00:00Z'))
    const [undated] = await seed(1, 'accepted')
    const [next] = await seed(1, 'accepted', day)
    const [open] = await seed(1, 'clarify', '2020-01-01')
    await seed(61, 'withdrawn')

    expect((await getDesk()).data.mine.map((r) => r.id).sort()).toEqual([next.id, open.id].sort())
    expect((await getDesk(salle.token)).data.inbox.map((p) => p.id).sort()).toEqual([next.parts[0].id, open.parts[0].id].sort())

    const readAll = async <T extends { id: string }>(token: string | undefined, path: string) => {
      const items: T[] = []
      let next: PastRequests<T>['next']
      let pages = 0
      do {
        const query = next ? `?${new URLSearchParams({ ...next })}` : ''
        const { status, data, text } = token ? await api.callAs<PastRequests<T>>(token, 'GET', path + query) : await api.call<PastRequests<T>>('member', 'GET', path + query)
        expect(status, text).toBe(200)
        expect(data.items.length).toBeLessThanOrEqual(30)
        expect(text).not.toMatch(/recipientIds|@exemple\.fr/)
        items.push(...data.items)
        next = data.next
        pages++
      } while (next)
      return { pages, ids: items.map((x) => x.id) }
    }
    const mine = await readAll<DepartmentRequest>(undefined, `${PATH}/past/mine`)
    expect(mine.pages).toBe(3)
    expect(new Set(mine.ids).size).toBe(64)
    expect(mine.ids).toHaveLength(64)
    expect(mine.ids.at(-1)).toBe(old.id)
    expect(mine.ids).toContain(undated.id)
    expect(mine.ids).not.toContain(open.id)
    const inbox = await readAll<AssignedPart>(salle.token, `${PATH}/past/inbox`)
    expect(new Set(inbox.ids).size).toBe(64)
    expect(inbox.ids).toHaveLength(64)

    const week = (token: string, monday: string) => api.callAs<PastRequests<AssignedPart>>(token, 'GET', `${PATH}/past/inbox?week=${monday}`)
    expect((await week(salle.token, '2026-01-05')).data.items.map((p) => p.id)).toEqual([old.parts[0].id])
    expect((await week(salle.token, '2026-01-12')).data).toEqual({ items: [] })
    expect((await week(salle.token, '2026-02-30')).status).toBe(400)
    expect((await week(salle.token, `2026-01-05&departmentId=${COM}`)).data.items).toEqual([])
    expect((await week(salle.token, `2026-01-05&departmentId=${ROOM}`)).data.items).toHaveLength(1)

    // Neither an admin, nor another department, nor the author in the place of the recipient.
    for (const token of [autreAdmin.token, communication.token, nouveau.token]) {
      expect((await readAll(token, `${PATH}/past/inbox`)).ids).toEqual([])
      expect((await readAll(token, `${PATH}/past/mine`)).ids).toEqual([])
      expect((await week(token, '2026-01-05')).data.items).toEqual([])
    }
    expect((await readAll(undefined, `${PATH}/past/inbox`)).ids).toEqual([])
    // Accepted a long time ago, or the account named afterwards: both conditions stay, whatever the page.
    await api.prisma.departmentRequestPart.update({ where: { id: old.parts[0].id }, data: { recipientIds: [] } })
    expect((await week(salle.token, '2026-01-05')).data.items).toEqual([])
    await clear()
  })

  it('un curseur que l’API n’a pas donné est refusé, jamais une erreur interne', async () => {
    for (const path of ['mine', 'inbox']) {
      const past = (at: string) => api.call('member', 'GET', `${PATH}/past/${path}?${new URLSearchParams({ at, id: 'x' })}`)
      expect((await past('2026-12-24T10:00:00.000Z')).status).toBe(200)
      for (const at of ['2026-12-24', '2026-12-24T10:00Z', '2026-12-24T10:00:00+0200', '2026-02-30T10:00:00.000Z']) expect((await past(at)).status, `${path} ${at}`).toBe(400)
    }
  })

  it('deux admins changent deux éléments différents : les deux passent ; le même envoi deux fois n’écrit rien', async () => {
    const opened = config
    const rename = (id: string, name: string): RequestSettings => ({ ...opened, departments: opened.departments.map((d) => d.id === id ? { ...d, name: `${RUN} ${name}` } : d) })
    const results = await Promise.all([update(rename(ROOM, 'Salle b')), update(rename(TECH, 'Technique b'))])
    expect(results.map((r) => r.status)).toEqual([200, 200])
    config = (await getSettings()).data
    expect(config.departments.find((d) => d.id === ROOM)?.name).toBe(`${RUN} Salle b`)
    expect(config.departments.find((d) => d.id === TECH)?.name).toBe(`${RUN} Technique b`)
    expect(config.revision).toBe(opened.revision + 2)

    expect((await update(rename(ROOM, 'Salle b'), undefined, opened)).data).toEqual(config)
    expect((await getSettings()).data.revision).toBe(config.revision)
    const refused = await update(rename(ROOM, 'Salle c'), undefined, opened)
    expect(refused).toMatchObject({ status: 409, data: { message: expect.stringContaining(`« ${RUN} Salle b » vient d’être modifié`) } })
    // Each is right alone; together, two departments would have the same name.
    expect((await update({ ...config, departments: [...config.departments, { id: `${RUN}-double`, name: `${RUN} technique B`, recipientIds: [] }] })).status).toBe(400)
  })

  it('qui a décidé : son nom pour les destinataires du volet, rien pour l’auteur ni pour les autres', async () => {
    await clear()
    await save(reviseRecipients(ROOM, [author, salle.id, technique.id]))
    const { data } = await submit(request())
    const [room] = data.parts
    const answer = await decision(room.id, { revision: 0, action: 'clarify', text: 'Quelle heure ?' }, technique.token)
    expect(answer.data.history.at(-1)?.by).toBe(`Technique ${RUN}`)
    const reply = await decision(room.id, { revision: 1, action: 'reply', text: 'Midi' })
    expect(reply).toMatchObject({ status: 200, data: { history: [{}, {}, { action: 'reply' }] } })
    const seen = (await getDesk(salle.token)).data.inbox.find((p) => p.id === room.id)!
    expect(seen.history.map((m) => m.by)).toEqual([undefined, `Technique ${RUN}`, `member ${RUN}`])

    const personal = await api.call('member', 'GET', '/me/data')
    for (const { text } of [reply, await getDesk(), personal, await getDesk(communication.token), await submit({ ...request(), id: newId() })]) {
      expect(text).not.toContain(technique.id)
      expect(text).not.toContain('"by"')
    }
    expect(personal.text).toContain('Quelle heure ?')
    expect((await getDesk(salle.token)).text).not.toContain(technique.id)

    const finished = await submit(request())
    await decision(finished.data.parts[0].id, { revision: 0, action: 'reject', text: 'Non' }, technique.token)
    const withdrawn = await api.call('member', 'POST', `${PATH}/${finished.data.id}/withdraw`)
    for (const { text } of [withdrawn, await api.call('member', 'GET', `${PATH}/past/mine`)]) {
      expect(text).toContain('reject')
      expect(text).not.toContain('"by"')
    }
    expect((await api.callAs(salle.token, 'GET', `${PATH}/past/inbox`)).text).toContain(`"by":"Technique ${RUN}"`)

    // A line from before, without an account; then the account that decided is deleted.
    const gone = await newAccount('Parti')
    const stored = await api.prisma.departmentRequestPart.findUniqueOrThrow({ where: { id: room.id } })
    const history = stored.history as { by?: string }[]
    await api.prisma.departmentRequestPart.update({ where: { id: room.id }, data: { history: history.map((m) => m.by === technique.id ? { ...m, by: gone.id } : { ...m, by: undefined }) as Prisma.InputJsonValue } })
    await api.prisma.user.delete({ where: { id: gone.id } })
    expect((await getDesk(salle.token)).data.inbox.find((p) => p.id === room.id)!.history.map((m) => m.by)).toEqual([undefined, 'compte supprimé', undefined])
    await clear()
    await save(reviseRecipients(ROOM, [author, salle.id]))
  })

  it('décision renvoyée après une réponse perdue : le résultat normal, même si le dossier a avancé ; un collègue, lui, est refusé', async () => {
    await clear()
    await save(reviseRecipients(ROOM, [author, salle.id, nouveau.id]))
    const { data } = await submit(request())
    const id = data.parts[0].id
    const ask: RequestDecision = { revision: 0, action: 'clarify', text: 'Quelle heure ?' }
    expect((await decision(id, ask, salle.token)).status).toBe(200)
    expect((await decision(id, ask, nouveau.token)).status).toBe(409)
    expect((await decision(id, { ...ask, text: 'Autre' }, salle.token)).status).toBe(409)
    expect((await decision(id, { revision: 1, action: 'reply', text: 'Midi' })).status).toBe(200)
    const again = await decision(id, ask, salle.token)
    expect(again).toMatchObject({ status: 200, data: { state: 'pending', revision: 2 } })
    expect(again.data.history).toHaveLength(3)
    // Only what they may still read: no longer a recipient, no answer.
    await save(reviseRecipients(ROOM, [author, nouveau.id]))
    expect((await decision(id, ask, salle.token)).status).toBe(404)
    await clear()
    await save(reviseRecipients(ROOM, [author, salle.id]))
  })

  it('temps réel : prévient exactement ceux dont la page change', async () => {
    await clear()
    const tokens = { salle: salle.token, technique: technique.token, communication: communication.token, nouveau: nouveau.token, autreAdmin: autreAdmin.token }
    const ids = { author, salle: salle.id, technique: technique.id, communication: communication.id, nouveau: nouveau.id, autreAdmin: autreAdmin.id }
    const desks = async () => new Map([['author', (await getDesk()).text], ...(await Promise.all(Object.entries(tokens).map(async ([name, token]) => [name, (await getDesk(token)).text] as const)))])
    const invalidate = vi.spyOn(RealtimeGateway.prototype, 'invalidate').mockResolvedValue()
    const check = async <T>(write: () => Promise<{ status: number; data: T }>) => {
      invalidate.mockClear()
      const before = await desks()
      const { status, data } = await write()
      expect(status).toBeLessThan(300)
      const after = await desks()
      const audience = invalidate.mock.calls[0][1]
      expect(audience).toBeDefined()
      const told = (await api.prisma.user.findMany({ where: { AND: [audience!, { id: { in: Object.values(ids) } }] }, select: { id: true } })).map((u) => u.id).sort()
      const changed = Object.entries(ids).filter(([name]) => before.get(name) !== after.get(name)).map(([, id]) => id).sort()
      expect(told).toEqual(changed)
      return { data, told }
    }
    const { data, told } = await check(() => submit(request()))
    expect(told).toEqual([author, salle.id, communication.id].sort())
    // The agreement of the room unblocks the communication: its page changes too.
    expect((await check(() => decision(data.parts[0].id, { revision: 0, action: 'accept', text: '' }, salle.token))).told).toHaveLength(3)
    expect((await check(() => api.call('member', 'POST', `${PATH}/${data.id}/withdraw`))).told).toHaveLength(3)

    invalidate.mockClear()
    await save({ ...config, circuits: config.circuits.map((c) => c.id === MEETING ? { ...c, description: 'Pour tous' } : c) })
    expect(invalidate.mock.calls[0][1]).toBeUndefined()
    await clear()
  })

  it('comptes absents ou modifiés : jamais de transfert de demande ancienne, réaffectation seulement aux nouveaux envois', async () => {
    const first = await submit(request())
    expect(first.status, first.text).toBe(201)
    const roomId = first.data.parts[0].id

    // The room has nobody left, and the communication waits for its agreement.
    const refused = await update(reviseRecipients(ROOM, [author, nouveau.id]))
    expect(refused).toMatchObject({ status: 409, data: { loss: 2, message: expect.stringContaining('1 volet en cours n’aura plus aucun destinataire, et 1 autre volet') } })
    expect((await update(reviseRecipients(ROOM, [author, nouveau.id]), 1)).status).toBe(409)
    expect((await getDesk(salle.token)).data.inbox.some((p) => p.id === roomId)).toBe(true)
    await save(reviseRecipients(ROOM, [author, nouveau.id]), 2)
    // Already lost: only the part of the communication counts now.
    expect((await update(reviseRecipients(COM, []))).data.loss).toBe(1)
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
