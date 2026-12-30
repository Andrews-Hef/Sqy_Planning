/** Limites de /auth quand toute l'église partage l'adresse IP du réseau de la salle. */
import 'reflect-metadata'
import { UnauthorizedException, type INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { ThrottlerModule } from '@nestjs/throttler'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { AuthController } from '../auth/auth.controller'
import { THROTTLING } from '../auth/auth.module'
import { AuthService } from '../auth/auth.service'

let app: INestApplication
let base: string

const refuse = () => {
  throw new UnauthorizedException()
}
const auth = { refresh: () => ({}), linkInfo: () => ({}), login: (_email: string, password: string) => (password === 'bon' ? {} : refuse()) }

beforeEach(async () => {
  const module = await Test.createTestingModule({ imports: [ThrottlerModule.forRoot(THROTTLING)], controllers: [AuthController], providers: [{ provide: AuthService, useValue: auth }] }).compile()
  app = module.createNestApplication({ logger: false })
  await app.listen(0, '127.0.0.1')
  base = `${await app.getUrl()}/auth`
})
afterEach(() => app.close())

const post = async (path: string, body: object) => (await fetch(`${base}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).status
const login = (email: string, password: string) => post('login', { email, password })

/** Status of each of `n` requests sent one after the other. */
async function each(n: number, send: (i: number) => Promise<number>) {
  const statuses: number[] = []
  for (let i = 0; i < n; i++) statuses.push(await send(i))
  return statuses
}

it('150 téléphones de la même salle renouvellent leur session', async () => {
  expect(new Set(await each(150, () => post('refresh', { refreshToken: 'x' })))).toEqual(new Set([200]))
})

it('300 personnes de la même salle se connectent, ou ouvrent leur invitation', async () => {
  expect(new Set(await each(300, (i) => login(`p${i}@exemple.fr`, 'bon')))).toEqual(new Set([200]))
  expect(new Set(await each(300, async (i) => (await fetch(`${base}/links/lien-${i}`)).status))).toEqual(new Set([200]))
})

it('dix essais par minute sur un même compte, quelle que soit l’écriture de l’adresse, sans bloquer les autres', async () => {
  const statuses = await each(12, (i) => login(i % 2 ? 'marie@exemple.fr' : ' Marie@Exemple.fr ', 'faux'))
  expect(statuses).toEqual([...Array(10).fill(401), 429, 429])
  expect(await login('marie@exemple.fr', 'bon')).toBe(429)
  expect(await login('paul@exemple.fr', 'bon')).toBe(200)
})

it('quatre cents essais par minute et par adresse IP, tous comptes confondus', async () => {
  const statuses = await each(401, (i) => login(`p${i}@exemple.fr`, 'faux'))
  expect(statuses.slice(0, 400)).toEqual(Array(400).fill(401))
  expect(statuses[400]).toBe(429)
})
