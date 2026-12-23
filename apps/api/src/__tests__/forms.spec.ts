import 'reflect-metadata'
import type { BadRequestException, Type } from '@nestjs/common'
import type { AuthUser, FormQuestion } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import { createValidationPipe } from '../common/validation.pipe'
import { CreateFormDto, RemoveFormDto, RespondDto, UpdateFormDto } from '../forms/forms.controller'
import { answerRefusal, formsWhere, isOpenOn, lossesOf, lossText, openingRefusal, questionsRefusal, readResponse, responsesCsv, sameQuestions, toFormAnswers, typeRefusal, type QuestionInput } from '../forms/rules'
import type { OrganizationService } from '../organization/organization.controller'
import type { PrismaService } from '../prisma/prisma.service'

const question = (id: string, patch: Partial<FormQuestion> = {}): FormQuestion => ({ id, title: `Titre ${id}`, help: '', type: 'text', required: false, options: [], ...patch })
const DAYS = [{ id: 'sam', name: 'Samedi' }, { id: 'dim', name: 'Dimanche, midi' }]
const ALL = [
  question('court'),
  question('long', { type: 'long' }),
  question('oui', { type: 'boolean' }),
  question('jour', { type: 'date' }),
  question('un', { type: 'choice', options: DAYS }),
  question('des', { type: 'choices', options: DAYS }),
]
const EMPTY = { text: null, date: null, flag: null, optionId: null }

describe('formulaire ouvert', () => {
  const TODAY = '2026-12-22'
  it('jusqu’à la date limite incluse, et seulement à l’état ouvert', () => {
    expect(isOpenOn({ status: 'open' }, TODAY)).toBe(true)
    expect(isOpenOn({ status: 'open', deadline: TODAY }, TODAY)).toBe(true)
    expect(isOpenOn({ status: 'open', deadline: '2026-12-21' }, TODAY)).toBe(false)
    for (const status of ['draft', 'closed'] as const) expect(isOpenOn({ status }, TODAY)).toBe(false)
  })

  it('refus : la date limite et la fermeture se distinguent', () => {
    expect(answerRefusal({ status: 'open' }, TODAY)).toBeNull()
    expect(answerRefusal({ status: 'open', deadline: '2026-12-21' }, TODAY)).toContain('date limite')
    expect(answerRefusal({ status: 'closed' }, TODAY)).toContain('fermé')
  })

  it('ne s’ouvre ni vide, ni après sa date limite', () => {
    expect(openingRefusal({ questions: [] }, TODAY)).toContain('au moins une question')
    expect(openingRefusal({ questions: ALL, deadline: '2026-12-21' }, TODAY)).toContain('date limite')
    expect(openingRefusal({ questions: ALL, deadline: TODAY }, TODAY)).toBeNull()
  })
})

describe('questions', () => {
  it('suivent les règles des choix des champs personnalisés', () => {
    expect(questionsRefusal(ALL.slice(0, 5))).toBeNull()
    for (const type of ['choice', 'choices'] as const) {
      expect(questionsRefusal([{ title: 'Jour', type, required: true }])).toBe('« Jour » : Ajoutez au moins un choix.')
      expect(questionsRefusal([{ title: 'Jour', type, required: true, options: [{ name: 'Été' }, { name: 'ete' }] }])).toContain('figure deux fois')
    }
    expect(questionsRefusal([{ title: 'Mot', type: 'long', required: true, options: [{ name: 'x' }] }])).toContain('« Mot »')
    expect(questionsRefusal([question('a'), question('a')])).toContain('doublon')
    expect(questionsRefusal([question('a', { type: 'choice', options: DAYS }), question('b', { type: 'choice', options: DAYS })])).toContain('doublon')
  })

  it('type : libre avant la première réponse, fixé ensuite ; renommer reste possible', () => {
    const after: QuestionInput[] = [{ ...ALL[0], type: 'long' }]
    expect(typeRefusal(ALL, after, false)).toBeNull()
    expect(typeRefusal(ALL, after, true)).toContain('« Titre court »')
    expect(typeRefusal(ALL, [{ ...ALL[0], title: 'Autre' }], true)).toBeNull()
  })

  it('dit quelles réponses seraient perdues, question et choix', () => {
    const uses = new Map([['court', 3], ['des', 4], ['sam', 1]])
    const after = ALL.filter((q) => q.id !== 'court' && q.id !== 'long').map((q) => (q.id === 'des' ? { ...q, options: [DAYS[1]] } : q))
    const losses = lossesOf(ALL, after, uses)
    expect(losses.map((l) => l.count)).toEqual([3, 1])
    expect(lossText(losses)).toBe('Ce changement efface des réponses déjà données : question « Titre court » (3 réponses), choix « Samedi » de « Titre des » (1 réponse).')
    expect(lossesOf(ALL, ALL.map((q) => ({ ...q, title: 'Renommée' })), uses)).toEqual([])
  })

  it('voit si elles ont changé, ordre compris', () => {
    expect(sameQuestions(ALL, ALL.map(({ help: _h, ...q }) => q))).toBe(true)
    expect(sameQuestions(ALL, ALL.toReversed())).toBe(false)
    expect(sameQuestions(ALL, ALL.map((q) => ({ ...q, required: true })))).toBe(false)
  })
})

describe('réponse', () => {
  const lines = (answers: Record<string, unknown>, questions = ALL) => readResponse(questions, Object.entries(answers).map(([questionId, value]) => ({ questionId, value })))
  const errors = (answers: Record<string, unknown>, questions = ALL) => (lines(answers, questions) as { errors?: string[] }).errors

  it('chaque type est lu, « non » compris ; un choix coché deux fois compte une fois', () => {
    expect(lines({ des: ['sam', 'sam'] })).toEqual({ lines: [{ ...EMPTY, questionId: 'des', optionId: 'sam' }] })
    expect(lines({ court: ' Ana ', long: 'a\nb', oui: false, jour: '2027-01-02', un: 'sam', des: ['dim', 'sam'] })).toEqual({
      lines: [
        { ...EMPTY, questionId: 'court', text: 'Ana' },
        { ...EMPTY, questionId: 'long', text: 'a\nb' },
        { ...EMPTY, questionId: 'oui', flag: false },
        { ...EMPTY, questionId: 'jour', date: new Date('2027-01-02') },
        { ...EMPTY, questionId: 'un', optionId: 'sam' },
        { ...EMPTY, questionId: 'des', optionId: 'dim' },
        { ...EMPTY, questionId: 'des', optionId: 'sam' },
      ],
    })
  })

  it.each([
    ['court', 'a\nb'],
    ['court', 'x'.repeat(201)],
    ['court', ['a']],
    ['long', 'x'.repeat(2001)],
    ['long', 'a\u0007b'],
    ['oui', 'true'],
    ['jour', '2027-02-30'],
    ['un', 'inconnu'],
    ['un', ['sam']],
    ['des', 'sam'],
    ['des', ['inconnu']],
    ['des', [null, 'sam']],
    ['des', [{ id: 'sam' }]],
    ['des', ['sam', 'dim', 'sam']],
    ['inconnue', 'x'],
  ])('refuse %s = %j', (id, value) => {
    expect(errors({ [id]: value })).toEqual([expect.any(String)])
  })

  it('obligatoire : absente, vide ou sans choix, elle est refusée ; « non » est une réponse', () => {
    const required = ALL.map((q) => ({ ...q, required: true }))
    expect(errors({}, required)).toHaveLength(6)
    expect(errors({ court: '  ', long: '\n', oui: false, jour: '2027-01-02', un: 'sam', des: [] }, required)).toEqual(['Titre court : réponse obligatoire.', 'Titre long : réponse obligatoire.', 'Titre des : réponse obligatoire.'])
    expect(errors({ court: ' ' })).toEqual(['Répondez à au moins une question.'])
  })

  it('relue comme elle a été envoyée', () => {
    const stored = (lines({ oui: false, des: ['sam', 'dim'], jour: '2027-01-02' }) as { lines: object[] }).lines.map((l) => ({ ...l, question: { type: ALL.find((q) => q.id === (l as { questionId: string }).questionId)!.type } }))
    expect(toFormAnswers(stored as Parameters<typeof toFormAnswers>[0])).toEqual([
      { questionId: 'oui', value: false },
      { questionId: 'jour', value: '2027-01-02' },
      { questionId: 'des', value: ['sam', 'dim'] },
    ])
  })
})

it('export CSV : une colonne par question, formules neutralisées, choix séparés sans ambiguïté', () => {
  const at = '2026-12-22T09:05:00Z'
  const csv = responsesCsv(
    [question('q', { title: '=1+1' }), ...ALL.slice(1)],
    [{ firstName: 'Ana', lastName: '@Test', createdAt: at, updatedAt: at, answers: [{ questionId: 'q', value: '=HYPERLINK("x")' }, { questionId: 'oui', value: false }, { questionId: 'jour', value: '2027-01-02' }, { questionId: 'un', value: 'sam' }, { questionId: 'des', value: ['dim', 'sam'] }] }],
  )
  expect(csv.split('\r\n').slice(0, 2)).toEqual([
    `\uFEFF"Nom";"Prénom";"Répondu le";"Modifié le";"'=1+1";"Titre long";"Titre oui";"Titre jour";"Titre un";"Titre des"`,
    `"'@Test";"Ana";"22/12/2026 10:05";"22/12/2026 10:05";"'=HYPERLINK(""x"")";"";"Non";"02/01/2027";"Samedi";"Samedi, ""Dimanche, midi"""`,
  ])
})

describe('requête', () => {
  const refusal = (metatype: Type, body: object, type: 'body' | 'query' = 'body') =>
    createValidationPipe()
      .transform(body, { type, metatype })
      .then(() => undefined, (err: BadRequestException) => (err.getResponse() as { message: string[] }).message)
  const q = { title: 'Nom', type: 'text', required: true }

  it('formulaire : titre, date, nombre et type des questions', async () => {
    expect(await refusal(CreateFormDto, { title: 'Repas', deadline: null, questions: [q] })).toBeUndefined()
    expect(await refusal(CreateFormDto, { title: ' ' })).toEqual(['Le titre du formulaire est obligatoire.'])
    expect(await refusal(CreateFormDto, { title: 'x', deadline: '2026-02-30' })).toHaveLength(1)
    expect(await refusal(CreateFormDto, { title: 'x', questions: Array(31).fill(q) })).toEqual(['Question : 30 au maximum dans la liste.'])
    expect(await refusal(CreateFormDto, { title: 'x', questions: [q, { ...q, title: '', type: 'fichier' }] })).toEqual(['Question 2 : Une question ne peut pas être vide.', 'Question 2 › Type : choix non reconnu.'])
    expect(await refusal(CreateFormDto, { title: 'x', status: 'open' })).toEqual(['Champ non reconnu : « status ».'])
    expect(await refusal(UpdateFormDto, { confirmedLoss: -1 })).toHaveLength(1)
    expect(await refusal(RemoveFormDto, { confirmedLoss: '3' }, 'query')).toBeUndefined()
    expect(await refusal(RemoveFormDto, { confirmedLoss: 'x' }, 'query')).toHaveLength(1)
  })

  it('réponse : personne d’autre ne peut être désigné, une question ne vient qu’une fois', async () => {
    expect(await refusal(RespondDto, { revision: 1, answers: [{ questionId: 'a', value: ['x'] }, { questionId: 'b', value: false }] })).toBeUndefined()
    expect(await refusal(RespondDto, { revision: 1, answers: [], personId: 'p2' })).toEqual(['Champ non reconnu : « personId ».'])
    expect(await refusal(RespondDto, { revision: 1, answers: [{ questionId: 'a', value: 1 }, { questionId: 'a', value: 2 }] })).toEqual(['Réponse : la liste contient un doublon.'])
    expect(await refusal(RespondDto, { revision: 1, answers: [{ questionId: 'a', value: null }] })).toEqual(['Réponse 1 › Valeur : champ obligatoire.'])
    expect(await refusal(RespondDto, { answers: [] })).toEqual(['Version des questions : champ obligatoire.'])
  })
})

it('/bootstrap : un membre ne demande que les formulaires ouverts et ses réponses, jamais le nombre des autres', async () => {
  const asked: string[] = []
  const prisma = new Proxy({}, {
    get: (_, table: string) => table === '$queryRaw' ? async () => [] : ({
      findMany: async ({ where }: { where?: object } = {}) => {
        if (table.startsWith('form')) asked.push(`${table} ${JSON.stringify(where)}`)
        return []
      },
      groupBy: async () => {
        asked.push(`${table} groupBy`)
        return []
      },
    }),
  }) as unknown as PrismaService
  const load = (role: AuthUser['role']) => new BootstrapService(prisma, { get: async () => ({}) } as unknown as OrganizationService).load({ id: 'u1', personId: 'p1', email: 'x@exemple.fr', role })
  const member = await load('member')
  expect('formCounts' in member).toBe(false)
  expect(asked).toContain('formResponse {"personId":"p1","formId":{"in":[]}}')
  expect(asked).not.toContain('formResponse groupBy')
  expect((await load('admin')).formCounts).toEqual([])
  expect(formsWhere({ id: 'u', email: '', personId: 'p', role: 'member' }, '2026-12-22')).toEqual({ status: 'open', OR: [{ deadline: null }, { deadline: { gte: new Date('2026-12-22') } }] })
})
