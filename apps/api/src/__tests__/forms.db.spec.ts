/**
 * Formulaires contre une vraie base : ce qu'un membre reçoit, réponses perdues, écritures au même instant.
 * Ignoré sans TEST_DATABASE_URL (la CI n'a pas de base). La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run forms.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { BootstrapData, Form, FormLossRefusal, FormResponse, MergePreview } from '@rassemble/shared'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { PrismaService } from '../prisma/prisma.service'
import { startApi, type Who } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const ROUNDS = 10
const KEEP = { firstName: 'kept', lastName: 'kept', gender: 'kept', email: 'kept', phone: 'kept', address: 'kept', city: 'kept', birthdate: 'kept', status: 'kept', joinedAt: 'kept', tags: 'kept', notes: 'kept' }

describe.skipIf(!url)('formulaires, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let prisma: PrismaService
  let ids: typeof api.ids
  const call = <T = unknown>(who: Who, method: string, path: string, body?: unknown) => api.call<T>(who, method, path, body)

  const text = (title: string, required = false) => ({ title, type: 'text', required })
  const choices = (title: string, names: string[]) => ({ title, type: 'choices', required: false, options: names.map((name) => ({ name })) })
  async function create(questions: object[], more: object = {}) {
    const { status, data } = await call<Form>('admin', 'POST', '/forms', { title: `${RUN} TITRE`, questions, ...more })
    expect(status).toBe(201)
    return data
  }
  async function createOpen(questions: object[], more: object = {}) {
    const { status, data } = await call<Form>('admin', 'POST', `/forms/${(await create(questions, more)).id}/open`)
    expect(status).toBe(200)
    return data
  }
  /** Answers by position of the question. */
  const answer = (form: Form, ...values: unknown[]) => ({ revision: form.revision, answers: values.flatMap((value, i) => (value === undefined ? [] : [{ questionId: form.questions[i].id, value }])) })
  const respond = (who: Who, form: Form, ...values: unknown[]) => call<FormResponse>(who, 'PUT', `/forms/${form.id}/response`, answer(form, ...values))
  const edit = (form: Form, body: object) => call<Form & FormLossRefusal>('admin', 'PATCH', `/forms/${form.id}`, { revision: form.revision, ...body })
  const responsesTo = (form: Form) => prisma.formResponse.findMany({ where: { formId: form.id }, include: { answers: true } })
  const bootstrap = (who: Who) => call<BootstrapData>(who, 'GET', '/bootstrap')

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    ;({ prisma, ids } = api)
  })
  afterEach(() => prisma.form.deleteMany({ where: { title: { startsWith: RUN } } }))
  afterAll(() => api.stop())

  it('un membre ne reçoit que les formulaires ouverts et ses propres réponses', async () => {
    const open = await createOpen([text('QUESTION-OUVERTE')])
    const draft = await create([text('QUESTION-BROUILLON')], { title: `${RUN} BROUILLON` })
    const closed = await createOpen([text('QUESTION-FERMEE')], { title: `${RUN} FERME` })
    const late = await createOpen([text('QUESTION-TARDIVE')], { title: `${RUN} TARDIF` })
    for (const form of [open, closed, late]) for (const who of ['member', 'admin'] as const) expect((await respond(who, form, `REPONSE-${who}`)).status).toBe(200)
    await call('admin', 'POST', `/forms/${closed.id}/close`)
    await edit(late, { deadline: '2020-01-01' })

    const seen = await bootstrap('member')
    expect(seen.data.forms.filter((f) => f.title.startsWith(RUN)).map((f) => f.id)).toEqual([open.id])
    expect(seen.data.formResponses.filter((r) => r.formId === open.id)).toMatchObject([{ personId: ids.member, answers: [{ value: 'REPONSE-member' }] }])
    expect(seen.data.formResponses.every((r) => r.personId === ids.member)).toBe(true)
    expect(seen.text).not.toMatch(/BROUILLON|FERME|TARDI|REPONSE-admin|formCounts/)

    const all = (await bootstrap('admin')).data
    expect(all.forms.filter((f) => f.title.startsWith(RUN))).toHaveLength(4)
    expect(all.formCounts).toContainEqual({ formId: open.id, responses: 2 })
    // Others' answers are read form by form, never in the shared data.
    expect(all.formResponses.every((r) => r.personId === ids.admin)).toBe(true)

    for (const form of [open, draft]) {
      const refused = [
        await call('member', 'POST', '/forms', { title: 'x' }),
        await call('member', 'PATCH', `/forms/${form.id}`, { title: 'x' }),
        await call('member', 'POST', `/forms/${form.id}/open`),
        await call('member', 'POST', `/forms/${form.id}/close`),
        await call('member', 'DELETE', `/forms/${form.id}`),
        await call('member', 'GET', `/forms/${form.id}/responses`),
        await call('member', 'GET', `/forms/${form.id}/export`),
      ]
      for (const { status, text: body } of refused) {
        expect(status).toBe(403)
        expect(body).not.toMatch(/QUESTION|REPONSE|BROUILLON|\d+ réponse/)
      }
    }
    expect((await respond('member', open, 'REPONSE-member')).text).not.toContain(ids.admin)

    const mine = await call<{ reponsesAuxFormulaires: { formulaire: string }[] }>('member', 'GET', '/me/data')
    expect(mine.data.reponsesAuxFormulaires.map((r) => r.formulaire).sort()).toEqual([`${RUN} FERME`, `${RUN} TARDIF`, `${RUN} TITRE`])
    expect(mine.text).not.toMatch(/REPONSE-admin|BROUILLON/)
  })

  it('un brouillon et un formulaire inconnu répondent exactement pareil', async () => {
    const draft = await create([text('SECRET')])
    for (const method of ['PUT', 'DELETE']) {
      const body = method === 'PUT' ? answer(draft, 'x') : undefined
      const [real, unknown] = [await call('member', method, `/forms/${draft.id}/response`, body), await call('member', method, `/forms/${randomUUID()}/response`, body)]
      expect(real).toEqual(unknown)
      expect(real.status).toBe(404)
      // Even with a wrong version or an answer that would be refused.
      if (body) expect(await call('member', method, `/forms/${draft.id}/response`, { revision: 99, answers: [] })).toEqual(unknown)
    }
  })

  it('réponse : une seule par personne, modifiable et retirable jusqu’à la fermeture', async () => {
    const form = await createOpen([text('Nom', true), choices('Jours', ['Samedi', 'Dimanche'])])
    const [sat, sun] = form.questions[1].options
    expect(await respond('member', form, undefined, [sat.id])).toMatchObject({ status: 400, text: expect.stringContaining('Nom : réponse obligatoire') })
    expect(await respond('member', form, 'A', [sat.id, sun.id])).toMatchObject({ status: 200, data: { answers: [{ value: 'A' }, { value: [sat.id, sun.id] }] } })
    expect((await respond('member', form, 'B', [sun.id])).status).toBe(200)
    expect((await bootstrap('member')).data.formResponses).toContainEqual(expect.objectContaining({ formId: form.id, answers: [{ questionId: form.questions[0].id, value: 'B' }, { questionId: form.questions[1].id, value: [sun.id] }] }))
    expect(await responsesTo(form)).toHaveLength(1)

    expect((await call('member', 'DELETE', `/forms/${form.id}/response`)).status).toBe(204)
    expect((await call('member', 'DELETE', `/forms/${form.id}/response`)).status).toBe(404)
    expect((await respond('member', form, 'C')).status).toBe(200)

    await call('admin', 'POST', `/forms/${form.id}/close`)
    expect(await respond('member', form, 'D')).toMatchObject({ status: 409, text: expect.stringContaining('fermé') })
    expect(await call('member', 'DELETE', `/forms/${form.id}/response`)).toMatchObject({ status: 409, text: expect.stringContaining('fermé') })
    await call('admin', 'POST', `/forms/${form.id}/open`)
    await edit(form, { deadline: '2020-01-01' })
    expect(await respond('member', form, 'D')).toMatchObject({ status: 409, text: expect.stringContaining('date limite') })
    expect((await responsesTo(form))[0].answers.map((a) => a.text)).toEqual(['C'])
  })

  it('après une réponse : renommer garde tout, le type est fixé, retirer demande le nombre exact', async () => {
    const form = await createOpen([text('Nom'), choices('Jours', ['Samedi', 'Dimanche'])])
    const [name, days] = form.questions
    const [sat, sun] = days.options
    await respond('member', form, 'A', [sat.id, sun.id])
    await respond('admin', form, 'B', [sat.id])

    const renamed = await edit(form, { questions: [{ ...name, title: 'Prénom' }, { ...days, options: [sun, { ...sat, name: 'Le samedi' }] }] })
    expect(renamed).toMatchObject({ status: 200, data: { revision: form.revision + 1 } })
    expect((await responsesTo(form)).flatMap((r) => r.answers)).toHaveLength(5)
    // Written on the previous version: refused, and nothing changes.
    expect(await respond('member', form, 'Z')).toMatchObject({ status: 409, text: expect.stringContaining('viennent de changer') })
    expect(await edit(form, { questions: [name] })).toMatchObject({ status: 409, text: expect.stringContaining('quelqu’un d’autre') })

    const current = renamed.data
    expect(await edit(current, { questions: [{ ...current.questions[0], type: 'long' }, current.questions[1]] })).toMatchObject({ status: 409, text: expect.stringContaining('le type d’une question ne change plus') })

    const onlySunday = { questions: [{ ...current.questions[1], options: [sun] }] }
    const asked = await edit(current, onlySunday)
    expect(asked).toMatchObject({ status: 409, data: { loss: 4, message: expect.stringMatching(/« Prénom » \(2 réponses\), choix « Le samedi » de « Jours » \(2 réponses\)/) } })
    expect((await edit(current, { ...onlySunday, confirmedLoss: 3 })).status).toBe(409)
    expect((await responsesTo(form)).flatMap((r) => r.answers)).toHaveLength(5)
    expect((await edit(current, { ...onlySunday, confirmedLoss: 4 })).status).toBe(200)
    expect((await responsesTo(form)).flatMap((r) => r.answers).map((a) => a.optionId)).toEqual([sun.id])
  })

  it('un titre ou une date changés ne gênent pas une réponse en cours', async () => {
    const form = await createOpen([text('Nom')])
    expect((await edit(form, { title: `${RUN} Autre`, intro: 'Bonjour', deadline: '2099-01-01', questions: form.questions })).data).toMatchObject({ revision: form.revision, intro: 'Bonjour', deadline: '2099-01-01' })
    expect((await respond('member', form, 'A')).status).toBe(200)
    expect((await edit(form, { deadline: null })).data.deadline).toBeUndefined()
  })

  it('un formulaire ouvert garde une question ; vide ou en retard, il ne s’ouvre pas', async () => {
    const empty = await create([])
    expect((await call('admin', 'POST', `/forms/${empty.id}/open`)).status).toBe(409)
    expect((await call('admin', 'POST', `/forms/${empty.id}/close`)).status).toBe(409)
    const late = await create([text('Nom')], { deadline: '2020-01-01' })
    expect(await call('admin', 'POST', `/forms/${late.id}/open`)).toMatchObject({ status: 409, text: expect.stringContaining('date limite') })
    expect((await edit(await createOpen([text('Nom')]), { questions: [] })).status).toBe(409)
  })

  it('suppression : le nombre de réponses effacées doit être le bon', async () => {
    const form = await createOpen([text('Nom')])
    await respond('member', form, 'A')
    expect(await call('admin', 'DELETE', `/forms/${form.id}`)).toMatchObject({ status: 409, data: { loss: 1, message: expect.stringContaining('1 réponse') } })
    await respond('admin', form, 'B')
    expect((await call('admin', 'DELETE', `/forms/${form.id}?confirmedLoss=1`)).status).toBe(409)
    expect((await call('admin', 'DELETE', `/forms/${form.id}?confirmedLoss=2`)).status).toBe(204)
    expect(await responsesTo(form)).toEqual([])
  })

  it('lecture par un admin : réponses et fichier CSV', async () => {
    const form = await createOpen([text('=Nom'), choices('Jours', ['Samedi', 'Dimanche'])])
    await respond('member', form, '=1+1', form.questions[1].options.map((o) => o.id))
    expect((await call<FormResponse[]>('admin', 'GET', `/forms/${form.id}/responses`)).data).toMatchObject([{ personId: ids.member, answers: [{ value: '=1+1' }, {}] }])
    const csv = (await call('admin', 'GET', `/forms/${form.id}/export`)).text
    expect(csv).toContain(`"'=Nom";"Jours"`)
    expect(csv).toMatch(new RegExp(`"${RUN}";"member";.*;"'=1\\+1";"Samedi, Dimanche"`))
    for (const path of ['responses', 'export']) expect((await call('admin', 'GET', `/forms/${randomUUID()}/${path}`)).status).toBe(404)
  })

  it('journal : création, ouverture, fermeture, export et suppression ; jamais une réponse ni un texte', async () => {
    const form = await createOpen([text('QUESTION')])
    await respond('member', form, 'REPONSE')
    await call('member', 'DELETE', `/forms/${form.id}/response`)
    await call('admin', 'GET', `/forms/${form.id}/export`)
    await call('admin', 'POST', `/forms/${form.id}/close`)
    await call('admin', 'DELETE', `/forms/${form.id}`)
    await vi.waitFor(async () => {
      const lines = await prisma.journalEntry.findMany({ where: { objectId: form.id }, orderBy: { id: 'asc' } })
      expect(lines.map((l) => `${l.action} ${l.type}`).sort()).toEqual(['create form', 'delete form', 'export form', 'update formClosing', 'update formOpening'])
      expect(JSON.stringify(lines)).not.toMatch(/QUESTION|REPONSE/)
    })
    const member = await prisma.user.findFirstOrThrow({ where: { personId: ids.member } })
    expect(await prisma.journalEntry.count({ where: { authorId: member.id } })).toBe(0)
  })

  it('double envoi au même instant : une seule réponse, entière, jamais d’erreur 500', async () => {
    const form = await createOpen([text('Nom'), text('Encore')])
    const answers = await Promise.all(Array.from({ length: 8 }, (_, i) => respond('member', form, `N${i}`, `N${i}`)))
    expect(answers.map((a) => a.status)).toEqual(Array(8).fill(200))
    const [response, ...others] = await responsesTo(form)
    expect(others).toEqual([])
    expect(response.answers).toHaveLength(2)
    expect(new Set(response.answers.map((a) => a.text)).size).toBe(1)
  })

  it('fermé pendant des réponses : aucune réponse acceptée après la fermeture', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const form = await createOpen([text('Nom')])
      const [closed, ...sent] = await Promise.all([call('admin', 'POST', `/forms/${form.id}/close`), respond('member', form, 'A'), respond('admin', form, 'B')])
      expect(closed.status).toBe(200)
      for (const { status } of sent) expect([200, 409]).toContain(status)
      expect(await responsesTo(form)).toHaveLength(sent.filter((s) => s.status === 200).length)
      expect((await respond('member', form, 'C')).status).toBe(409)
    }
  })

  it('question retirée pendant une réponse : soit la réponse est refusée, soit le retrait redemande', async () => {
    for (let round = 0; round < ROUNDS * 2; round++) {
      const form = await createOpen([text('Nom'), choices('Jours', ['A', 'B'])])
      const [a, b] = form.questions[1].options
      const change = () => edit(form, { questions: round % 2 ? [form.questions[0]] : [form.questions[0], { ...form.questions[1], options: [b] }] })
      const send = () => respond('member', form, 'A', [a.id])
      const [edited, sent] = round % 4 < 2 ? await Promise.all([change(), send()]) : (await Promise.all([send(), change()])).reverse()
      expect([[200, 409], [409, 200]]).toContainEqual([edited.status, sent.status])
      expect((await responsesTo(form)).flatMap((r) => r.answers)).toHaveLength(sent.status === 200 ? 2 : 0)
    }
  })

  it('formulaire supprimé pendant une réponse : la réponse est refusée, ou la suppression redemande', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const form = await createOpen([text('Nom')])
      const [removed, sent] = await Promise.all([call('admin', 'DELETE', `/forms/${form.id}`), respond('member', form, 'A')])
      expect([[204, 404], [409, 200]]).toContainEqual([removed.status, sent.status])
    }
  })

  it('fiche supprimée ou fusionnée pendant sa réponse et un changement de question : rien d’orphelin, jamais d’erreur 500', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const [first, second] = [await createOpen([text('Nom'), text('Retirée')]), await createOpen([text('Nom'), text('Retirée')])]
      const [kept, leaving] = [await api.newPerson(), await api.newPerson()]
      const token = await api.signIn(leaving, 'member')
      const send = (form: Form) => api.callAs(token, 'PUT', `/forms/${form.id}/response`, answer(form, 'L', 'L'))
      expect((await send(first)).status).toBe(200)
      await prisma.formResponse.create({ data: { formId: first.id, personId: kept, updatedAt: new Date('2020-01-01') } })
      const merging = round % 2 === 0
      const [gone, ...others] = await Promise.all([
        merging ? call('admin', 'POST', `/people/${kept}/merge`, { absorbedId: leaving, choices: KEEP }) : call('admin', 'DELETE', `/people/${leaving}`),
        send(first),
        send(second),
        edit(first, { questions: [first.questions[0]], confirmedLoss: 1 }),
      ])
      expect(gone.status).toBe(merging ? 200 : 204)
      for (const { status, text: body } of others) {
        expect(status).toBeLessThan(500)
        expect(body).not.toContain('viennent d’être modifiées par quelqu’un d’autre. Réessayez')
      }
      expect(await prisma.formResponse.count({ where: { personId: leaving } })).toBe(0)
      // The latest one is that of the absorbed fiche.
      if (merging) expect((await responsesTo(first)).map((r) => [r.personId, r.answers[0].text])).toEqual([[kept, 'L']])
    }
  })

  it('fusion : l’aperçu dit quelle réponse reste', async () => {
    const form = await createOpen([text('Nom')])
    const [kept, absorbed] = [await api.newPerson(), await api.newPerson()]
    for (const [personId, day] of [[kept, '2026-05-01'], [absorbed, '2026-04-02']] as const)
      await prisma.formResponse.create({ data: { formId: form.id, personId, updatedAt: new Date(`${day}T10:00:00Z`), answers: { create: { questionId: form.questions[0].id, text: day } } } })
    const preview = (await call<MergePreview>('admin', 'GET', `/people/${kept}/merge/${absorbed}`)).data
    expect(preview.relations).toContainEqual({ key: 'formResponses', label: 'Réponses aux formulaires', moved: 0, merged: 1 })
    expect(preview.warnings).toEqual([expect.stringContaining('du 1 mai 2026')])
    expect((await call('admin', 'POST', `/people/${kept}/merge`, { absorbedId: absorbed, choices: KEEP })).status).toBe(200)
    expect((await responsesTo(form)).map((r) => [r.personId, r.answers[0].text])).toEqual([[kept, '2026-05-01']])
  })
})
