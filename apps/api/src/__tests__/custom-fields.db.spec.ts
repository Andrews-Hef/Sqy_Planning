/**
 * Champs personnalisés contre une vraie base : droits d'un membre, écritures au même instant, suppressions.
 * Ignoré sans TEST_DATABASE_URL (la CI n'a pas de base). La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run custom-fields.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { INestApplication } from '@nestjs/common'
import { HttpAdapterHost } from '@nestjs/core'
import { Test } from '@nestjs/testing'
import type { BootstrapData, CustomField } from '@rassemble/shared'
import * as argon2 from 'argon2'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { AppModule } from '../app.module'
import { ApiExceptionFilter } from '../common/api-exception.filter'
import { PrismaExceptionFilter } from '../common/prisma-exception.filter'
import { createValidationPipe } from '../common/validation.pipe'
import { PrismaService } from '../prisma/prisma.service'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`

describe.skipIf(!url)('champs personnalisés, vraie base', () => {
  let app: INestApplication
  let base: string
  let prisma: PrismaService
  const tokens = { admin: '', member: '' }
  const ids = { admin: randomUUID(), member: randomUUID() }

  type Who = keyof typeof tokens
  async function call<T = unknown>(who: Who, method: string, path: string, body?: unknown) {
    const res = await fetch(`${base}/api${path}`, { method, headers: { authorization: `Bearer ${tokens[who]}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
    const text = await res.text()
    return { status: res.status, text, data: (text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text) as T }
  }
  const fiche = (id: string, firstName: string) => ({ id, firstName, lastName: RUN, gender: 'F' as const, status: 'membre' as const, tags: [], joinedAt: new Date('2026-01-01') })
  const createField = async (name: string, more: object = { type: 'text' }) => {
    const { status, data } = await call<CustomField>('admin', 'POST', '/custom-fields', { name: `${RUN} ${name}`, ...more })
    expect(status).toBe(201)
    return data
  }
  const fill = (personId: string, fieldId: string, value: unknown) => call('admin', 'PATCH', `/people/${personId}`, { customValues: [{ fieldId, value }] })
  const valuesOf = (personId: string) => prisma.customValue.findMany({ where: { personId } })
  const newPerson = async (firstName = 'Test') => (await prisma.person.create({ data: fiche(randomUUID(), firstName) })).id

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', url)
    vi.stubEnv('JWT_ACCESS_SECRET', 'acces-de-test')
    vi.stubEnv('JWT_REFRESH_SECRET', 'rafraichissement-de-test')
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile()
    app = module.createNestApplication({ logger: false })
    app.setGlobalPrefix('api')
    app.useGlobalPipes(createValidationPipe())
    const { httpAdapter } = app.get(HttpAdapterHost)
    app.useGlobalFilters(new ApiExceptionFilter(httpAdapter), new PrismaExceptionFilter(httpAdapter))
    await app.listen(0, '127.0.0.1')
    base = await app.getUrl()
    prisma = app.get(PrismaService)
    const passwordHash = await argon2.hash('essai')
    for (const role of ['admin', 'member'] as const) {
      const email = `${RUN}-${role}@exemple.fr`
      await prisma.person.create({ data: { ...fiche(ids[role], role), user: { create: { email, passwordHash, role } } } })
      const res = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'essai' }) })
      tokens[role] = ((await res.json()) as { accessToken: string }).accessToken
    }
  })
  const clean = () => prisma.customField.deleteMany({ where: { name: { startsWith: RUN } } })
  afterEach(clean)
  afterAll(async () => {
    const people = { lastName: RUN }
    const users = await prisma.user.findMany({ where: { person: people }, select: { id: true } })
    await prisma.journalEntry.deleteMany({ where: { authorId: { in: users.map((u) => u.id) } } })
    await prisma.person.deleteMany({ where: people })
    await app.close()
    vi.unstubAllEnvs()
  })

  it('un membre ne reçoit rien, sauf ses propres valeurs dans ses données', async () => {
    const secret = await createField('NOM-A')
    const unfilled = await createField('NOM-B')
    await fill(ids.member, secret.id, 'VALEUR-MEMBRE')
    await fill(ids.admin, unfilled.id, 'VALEUR-AUTRUI')

    const bootstrap = await call<BootstrapData>('member', 'GET', '/bootstrap')
    expect(bootstrap.status).toBe(200)
    expect(bootstrap.text).not.toMatch(/NOM-|VALEUR-|custom/i)

    const refused = [
      await call('member', 'POST', '/custom-fields', { name: `${RUN} NOM-A`, type: 'text' }),
      await call('member', 'PATCH', `/custom-fields/${secret.id}`, { name: 'x' }),
      await call('member', 'POST', `/custom-fields/${secret.id}/move`, { direction: 1 }),
      await call('member', 'DELETE', `/custom-fields/${secret.id}`),
      await call('member', 'PATCH', `/people/${ids.member}`, { customValues: [{ fieldId: secret.id, value: 'x' }] }),
      await call('member', 'GET', `/people/${ids.member}/data`),
      await call('member', 'GET', '/people/export'),
      await call('member', 'GET', `/people/${ids.member}/merge/${ids.admin}`),
    ]
    for (const { status, text } of refused) {
      expect(status).toBe(403)
      expect(text).not.toMatch(/NOM-|VALEUR-/)
    }

    const mine = await call<{ champsPersonnalises: unknown }>('member', 'GET', '/me/data')
    expect(mine.data.champsPersonnalises).toEqual([{ champ: secret.name, valeur: 'VALEUR-MEMBRE' }])
    expect(mine.text).not.toMatch(/NOM-B|VALEUR-AUTRUI/)
    expect((await call<{ champsPersonnalises: unknown }>('admin', 'GET', `/people/${ids.member}/data`)).data.champsPersonnalises).toEqual([{ champ: secret.name, valeur: 'VALEUR-MEMBRE' }])
  })

  it('un admin ne supprime pas sa propre fiche, donc son accès', async () => {
    const refused = await call('admin', 'DELETE', `/people/${ids.admin}`)
    expect(refused).toMatchObject({ status: 400, text: expect.stringContaining('votre propre fiche') })
    expect(await prisma.user.count({ where: { personId: ids.admin } })).toBe(1)
  })

  it('la réponse d’une fiche ne répète pas les valeurs, et le journal n’en garde aucune', async () => {
    const field = await createField('Journal')
    const answer = await fill(ids.member, field.id, 'VALEUR-MEMBRE')
    expect(answer.status).toBe(200)
    expect(answer.text).not.toContain('VALEUR-MEMBRE')
    await vi.waitFor(async () => {
      const lines = await prisma.journalEntry.findMany({ where: { objectId: { in: [field.id, ids.member] } } })
      expect(lines.map((l) => l.type)).toEqual(expect.arrayContaining(['customField', 'person']))
      expect(JSON.stringify(lines, (_, v) => (typeof v === 'bigint' ? String(v) : v))).not.toMatch(/VALEUR|Journal/)
    })
  })

  it('même champ créé plusieurs fois au même instant : un seul est créé, les autres sont refusés', async () => {
    const answers = await Promise.all(Array.from({ length: 8 }, (_, i) => call('admin', 'POST', '/custom-fields', { name: i % 2 ? `${RUN} double` : `${RUN} DOUBLE`, type: 'text' })))
    expect(answers.map((a) => a.status).sort()).toEqual([201, ...Array(7).fill(409)])
    expect(await prisma.customField.count({ where: { name: { startsWith: RUN } } })).toBe(1)
  })

  it('champ supprimé pendant qu’on remplit ou supprime des fiches : ni erreur 500, ni valeur orpheline', async () => {
    const people = await Promise.all(Array.from({ length: 6 }, () => newPerson()))
    for (let round = 0; round < 5; round++) {
      const field = await createField(`course ${round}`, { type: 'choice', options: [{ name: 'A' }] })
      const leaving = await newPerson()
      await fill(leaving, field.id, field.options[0].id)
      const writes = people.map((id) => fill(id, field.id, field.options[0].id))
      const [removed, left, ...filled] = await Promise.all([call('admin', 'DELETE', `/custom-fields/${field.id}`), call('admin', 'DELETE', `/people/${leaving}`), ...writes])
      expect([removed.status, left.status]).toEqual([204, 204])
      for (const { status } of filled) expect([200, 409]).toContain(status)
      expect(await prisma.customValue.count({ where: { fieldId: field.id } })).toBe(0)
      expect(await prisma.customFieldOption.count({ where: { fieldId: field.id } })).toBe(0)
    }
  })

  it('choix retiré pendant qu’on le choisit : soit le retrait est refusé, soit la valeur', async () => {
    const id = await newPerson()
    for (let round = 0; round < 5; round++) {
      const field = await createField(`choix ${round}`, { type: 'choice', options: [{ name: 'A' }, { name: 'B' }] })
      const [a, b] = field.options
      const [edited, filled] = await Promise.all([call('admin', 'PATCH', `/custom-fields/${field.id}`, { options: [b] }), fill(id, field.id, a.id)])
      expect([[200, 400], [409, 200]]).toContainEqual([edited.status, filled.status])
    }
  })

  it('même valeur enregistrée, fiche supprimée ou fusionnée au même instant : jamais d’erreur 500', async () => {
    const field = await createField('fiche')
    const choices = { firstName: 'kept', lastName: 'kept', gender: 'kept', email: 'kept', phone: 'kept', address: 'kept', city: 'kept', birthdate: 'kept', status: 'kept', joinedAt: 'kept', tags: 'both', notes: 'both' }
    for (let round = 0; round < 5; round++) {
      const [kept, absorbed, deleted] = [await newPerson(), await newPerson(), await newPerson()]
      const answers = await Promise.all([
        fill(kept, field.id, 'K1'),
        fill(kept, field.id, 'K2'),
        fill(absorbed, field.id, 'A'),
        call('admin', 'POST', `/people/${kept}/merge`, { absorbedId: absorbed, choices, customChoices: [{ fieldId: field.id, source: 'kept' }] }),
        fill(deleted, field.id, 'D'),
        call('admin', 'DELETE', `/people/${deleted}`),
      ])
      for (const { status } of answers) expect(status).toBeLessThan(500)
      expect(answers[3].status).toBe(200)
      expect(await valuesOf(absorbed)).toEqual([])
      expect(await valuesOf(deleted)).toEqual([])
      expect(await valuesOf(kept)).toHaveLength(1)
    }
  })

  it('vider, renommer un choix, retirer un choix utilisé, supprimer une fiche', async () => {
    const field = await createField('suivi', { type: 'choice', options: [{ name: 'A' }, { name: 'B' }] })
    const flag = await createField('oui-non', { type: 'boolean' })
    const [a, b] = field.options
    const id = await newPerson()
    await fill(id, field.id, a.id)
    await fill(id, flag.id, false)

    const renamed = await call<CustomField>('admin', 'PATCH', `/custom-fields/${field.id}`, { options: [b, { ...a, name: 'Autre nom' }] })
    expect(renamed.data.options).toEqual([b, { id: a.id, name: 'Autre nom' }])
    const refused = await call('admin', 'PATCH', `/custom-fields/${field.id}`, { options: [b] })
    expect(refused).toMatchObject({ status: 409, text: expect.stringContaining('« Autre nom » (1 fiche)') })
    expect((await valuesOf(id)).map((v) => v.optionId ?? v.flag).sort()).toEqual([a.id, false].sort())

    expect((await fill(id, field.id, null)).status).toBe(200)
    expect(await valuesOf(id)).toMatchObject([{ fieldId: flag.id, flag: false }])
    expect((await call('admin', 'PATCH', `/custom-fields/${field.id}`, { options: [b] })).status).toBe(200)

    expect((await call('admin', 'DELETE', `/people/${id}`)).status).toBe(204)
    expect(await valuesOf(id)).toEqual([])
  })

  it('une valeur refusée annule tout l’enregistrement de la fiche, à la création aussi', async () => {
    const field = await createField('date', { type: 'date' })
    const id = randomUUID()
    const body = { id, firstName: 'Avant', lastName: RUN, gender: 'F', status: 'membre', tags: [], joinedAt: '2026-01-01' }
    const refused = await call('admin', 'POST', '/people', { ...body, customValues: [{ fieldId: field.id, value: '2026-02-30' }] })
    expect(refused).toMatchObject({ status: 400, text: expect.stringContaining('date invalide') })
    expect(await prisma.person.count({ where: { id } })).toBe(0)

    expect((await call('admin', 'POST', '/people', { ...body, customValues: [{ fieldId: field.id, value: '2026-02-28' }] })).status).toBe(201)
    expect((await call('admin', 'PATCH', `/people/${id}`, { firstName: 'Après', customValues: [{ fieldId: field.id, value: 'demain' }] })).status).toBe(400)
    expect(await prisma.person.findUnique({ where: { id }, include: { customValues: true } })).toMatchObject({ firstName: 'Avant', customValues: [{ date: new Date('2026-02-28') }] })
  })
})
