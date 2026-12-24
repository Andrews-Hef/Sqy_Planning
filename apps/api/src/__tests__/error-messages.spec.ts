import { Body, Controller, ForbiddenException, Get, Logger, Param, Post, Query, type INestApplication } from '@nestjs/common'
import { HttpAdapterHost } from '@nestjs/core'
import { Test } from '@nestjs/testing'
import { PrismaPg } from '@prisma/adapter-pg'
import { getMetadataStorage } from 'class-validator'
import { inspect } from 'node:util'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { AppModule } from '../app.module'
import { CreateEventDto } from '../calendar/calendar.controller'
import { ApiExceptionFilter } from '../common/api-exception.filter'
import { PrismaExceptionFilter } from '../common/prisma-exception.filter'
import { createValidationPipe, FIELD_LABELS, RULE_MESSAGES } from '../common/validation.pipe'
import { Prisma, PrismaClient } from '../generated/prisma/client'
import { CreateServiceTypeDto } from '../services/setup.controller'
import { CreateSongDto, UpdateSongDto } from '../services/songs.controller'

@Controller()
class ProbeController {
  @Post('songs')
  song(@Body() dto: CreateSongDto) {
    return dto
  }

  /** Every field is optional. */
  @Post('songs/edit')
  editSong(@Body() dto: UpdateSongDto) {
    return dto
  }

  @Get('songs/:id')
  readSong(@Param('id') id: string, @Query('list') list?: string) {
    return { id, list }
  }

  @Post('events')
  event(@Body() dto: CreateEventDto) {
    return dto
  }

  @Post('service-types')
  serviceType(@Body() dto: CreateServiceTypeDto) {
    return dto
  }

  @Get('crash')
  crash() {
    throw new Error('connexion à db:5432 refusée')
  }

  @Get('database')
  database() {
    throw new Prisma.PrismaClientKnownRequestError('Table "User" does not exist', { code: 'P2021', clientVersion: 'x' })
  }

  /** Refused by Prisma itself, before any connection. */
  @Get('refused-query')
  async refusedQuery() {
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: 'postgresql://localhost:1/jamais-ouverte' }) })
    await prisma.household.create({ data: { name: 'Famille Secret', members: { create: [{ role: 'adulte' } as never] } } })
  }

  @Get('duplicate')
  duplicate() {
    throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'x' })
  }

  /** The two reasons Prisma gives this code: no connection free in time, or a transaction that lasted too long. */
  @Get('transaction/:reason')
  transaction(@Param('reason') reason: string) {
    const message = reason === 'busy' ? 'Unable to start a transaction in the given time.' : 'A query cannot be executed on an expired transaction.'
    throw new Prisma.PrismaClientKnownRequestError(`Transaction API error: ${message}`, { code: 'P2028', clientVersion: 'x' })
  }

  @Get('postgres/:code')
  postgres(@Param('code') originalCode: string) {
    throw new Prisma.PrismaClientKnownRequestError('Database error', { code: 'P2010', clientVersion: 'x', meta: { driverAdapterError: { cause: { originalCode } } } })
  }

  @Get('forbidden')
  forbidden() {
    throw new ForbiddenException('Accès réservé aux administrateurs')
  }
}

let app: INestApplication
let url: string

beforeAll(async () => {
  const module = await Test.createTestingModule({ controllers: [ProbeController] }).compile()
  app = module.createNestApplication({ logger: false })
  const { httpAdapter } = app.get(HttpAdapterHost)
  app.useGlobalPipes(createValidationPipe())
  app.useGlobalFilters(new ApiExceptionFilter(httpAdapter), new PrismaExceptionFilter(httpAdapter))
  await app.listen(0, '127.0.0.1')
  url = await app.getUrl()
})
afterAll(() => app.close())

async function call(path: string, body?: string, headers: Record<string, string> = {}) {
  const res = await fetch(`${url}${path}`, body === undefined ? {} : { method: 'POST', body, headers: { 'content-type': 'application/json', ...headers } })
  const data = (await res.json()) as { message: string | string[]; statusCode: number }
  expect(data.statusCode ?? res.status).toBe(res.status)
  return { status: res.status, message: data.message }
}
const post = (path: string, body: unknown) => call(path, JSON.stringify(body))

describe('messages de validation', () => {
  it('une seule erreur par champ, en français', async () => {
    expect(await post('/songs', {})).toEqual({ status: 400, message: ['Le titre est obligatoire.', 'Ajoutez au moins une section avec des paroles.'] })
    expect(await post('/songs', { title: 'a'.repeat(201), key: 3, sections: [] })).toEqual({
      status: 400,
      message: ['Titre : 200 caractères au maximum.', 'Tonalité : texte attendu.'],
    })
  })

  it('situe une erreur dans une liste sans chemin technique', async () => {
    const sections = [{ type: 'couplet', text: 'Ô joie' }, { type: 'zzz', number: 0 }]
    expect(await post('/songs', { title: 'Été', sections })).toEqual({
      status: 400,
      message: ['Section 2 : Type de section inconnu.', 'Section 2 › Numéro : 1 au minimum.', 'Section 2 › Texte : champ obligatoire.'],
    })
    expect((await post('/service-types', { name: 'Culte', defaultTime: '10:00', template: [{ kind: 'item', title: ' ', durationMin: 700 }] })).message).toEqual([
      'Étape du modèle 1 › Titre : champ obligatoire.',
      'Étape du modèle 1 › Durée en minutes : 600 au maximum.',
    ])
  })

  it('un élément de liste vide ou qui n’est pas un objet', async () => {
    for (const [item, reason] of [[null, 'champ obligatoire'], ['texte', 'format invalide']]) expect(await post('/songs', { title: 'Été', sections: [item] })).toEqual({ status: 400, message: [`Section 1 : ${reason}.`] })
  })

  it('signale un champ inconnu et une requête qui n’est pas un objet', async () => {
    expect((await post('/songs', { title: 'Été', sections: [], lyrics: 'x' })).message).toEqual(['Champ non reconnu : « lyrics ».'])
    expect(await post('/songs/edit', [])).toEqual({ status: 400, message: ['Requête invalide : données manquantes ou mal formées.'] })
  })

  it('refuse un caractère que la base ne peut pas garder, où qu’il soit', async () => {
    const refused = { status: 400, message: 'Un texte contient un caractère illisible : effacez-le et retapez-le.' }
    const song = (text: string) => ({ title: 'Été', sections: [{ type: 'couplet', text }] })
    for (const text of ['Ô\0 joie', 'Ô joie \ud83d']) expect(await post('/songs', song(text))).toEqual(refused)
    expect(await call('/songs/a%00b')).toEqual(refused)
    expect(await call('/songs/a?list=%00')).toEqual(refused)
    expect((await post('/songs', song('Ô joie 🎵\tà\u0001 tous'))).status).toBe(201)
  })

  it('refuse une date qui n’existe pas', async () => {
    const event = { title: 'Été', category: 'culte', durationMin: 60, checkInEnabled: false }
    for (const start of ['2027-02-30', '2027-02-30T10:00:00Z', '2027-W01', '20270101', '2027-400', '+275760-09-13', '9999-12-31T23:59:59-14:00', '0001-01-01T00:00:00+14:00'])
      expect(await post('/events', { ...event, start }), start).toEqual({ status: 400, message: ['Début : date invalide.'] })
    for (const start of ['2028-02-29T10:00:00+01:00', '9999-12-31T23:59:59Z', '0001-01-01']) expect((await post('/events', { ...event, start })).status, start).toBe(201)
    const registration = { maxPerSignup: 1, question: '', deadline: '2027-13-45' }
    expect((await post('/events', { ...event, start: '2028-02-29', registration })).message).toEqual(['Inscriptions : Date limite invalide.'])
  })

  it('refuse des données imbriquées sans fin', async () => {
    const message = 'Requête invalide : données manquantes ou mal formées.'
    expect(await call('/songs', `{"sections":${'['.repeat(20_000)}${']'.repeat(20_000)}}`)).toEqual({ status: 400, message })
  })

  it('refuse une liste à la place d’un élément de liste', async () => {
    const refused = { status: 400, message: 'Requête invalide : données manquantes ou mal formées.' }
    for (const sections of [[[]], [[[]]], [[{ type: 'couplet', text: 'Ô joie' }]]]) expect(await post('/songs', { title: 'Été', sections }), JSON.stringify(sections)).toEqual(refused)
  })

  it('résume au-delà de cinq erreurs', async () => {
    const unknown = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`champ${i}`, i]))
    const { message } = await post('/songs', { title: 'Été', sections: [], ...unknown })
    expect(message).toHaveLength(6)
    expect(message[5]).toBe('Et 45 autres erreurs.')
  })

  it('chaque champ et chaque règle des DTO de l’API ont un texte en français', () => {
    expect(AppModule).toBeDefined() // loads every controller, hence every DTO
    const storage = getMetadataStorage() as unknown as { validationMetadatas: Map<unknown, { propertyName: string; name?: string; type: string }[]> }
    const rules = [...storage.validationMetadatas.values()].flat()
    expect(rules.length).toBeGreaterThan(100)
    expect([...new Set(rules.map((r) => r.propertyName))].filter((p) => !FIELD_LABELS[p])).toEqual([])
    const named = rules.filter((r) => r.type !== 'conditionalValidation').map((r) => r.name ?? r.type)
    expect([...new Set(named)].filter((name) => !RULE_MESSAGES[name])).toEqual([])
  })
})

describe('erreurs de Nest, d’Express et de la base', () => {
  it('gardent leur code HTTP, avec un message en français', async () => {
    expect(await call('/songs', '{bad')).toEqual({ status: 400, message: 'Requête invalide : données illisibles.' })
    expect(await post('/songs', { title: 'a'.repeat(200_000) })).toEqual({ status: 413, message: 'Envoi trop volumineux.' })
    expect(await call('/songs', '{}', { 'content-encoding': 'zzz' })).toEqual({ status: 415, message: 'Format de données non pris en charge.' })
    expect(await call('/nulle-part')).toEqual({ status: 404, message: 'Adresse introuvable.' })
  })

  it('une panne ne révèle aucun détail', async () => {
    const internal = { status: 500, message: 'Erreur interne. Réessayez dans quelques instants.' }
    expect(await call('/crash')).toEqual(internal)
    expect(await call('/database')).toEqual(internal)
  })

  it('la sortie du serveur donne la cause d’une panne, pas ce que la requête devait écrire', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {})
    expect((await call('/refused-query')).status).toBe(500)
    const logged = error.mock.calls.map((args) => inspect(args)).join()
    error.mockRestore()
    expect(logged).toContain('Argument `person` is missing')
    expect(logged).toContain('refusedQuery')
    expect(logged).not.toContain('Famille Secret')
  })

  it('une valeur refusée par PostgreSQL ou un interblocage n’est pas une panne', async () => {
    for (const code of ['22008', '54000']) expect((await call(`/postgres/${code}`)).status, code).toBe(400)
    for (const code of ['40P01', '40001']) expect(await call(`/postgres/${code}`), code).toEqual({ status: 409, message: 'Ces données viennent d’être modifiées par quelqu’un d’autre. Réessayez.' })
    expect((await call('/postgres/42P01')).status).toBe(500)
  })

  it('une base trop occupée n’est pas un changement fait par quelqu’un d’autre', async () => {
    expect(await call('/transaction/busy')).toEqual({ status: 503, message: 'Le serveur est très occupé. Réessayez dans quelques instants.' })
    expect((await call('/transaction/expired')).status).toBe(409)
  })

  it('les messages écrits dans l’API ne changent pas', async () => {
    expect(await call('/forbidden')).toEqual({ status: 403, message: 'Accès réservé aux administrateurs' })
    expect(await call('/duplicate')).toEqual({ status: 409, message: 'Cet élément existe déjà.' })
  })
})
