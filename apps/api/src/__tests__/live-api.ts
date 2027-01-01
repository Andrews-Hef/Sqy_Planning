/** Toute l'API sur une vraie base, avec un admin et un membre connectés : commun aux *.db.spec.ts qui passent par ses routes. */
import { randomUUID } from 'node:crypto'
import { HttpAdapterHost } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'
import { Test } from '@nestjs/testing'
import * as argon2 from 'argon2'
import { vi } from 'vitest'
import { AppModule } from '../app.module'
import { ApiExceptionFilter } from '../common/api-exception.filter'
import { acceptImports } from '../common/import-body'
import { PrismaExceptionFilter } from '../common/prisma-exception.filter'
import { createValidationPipe } from '../common/validation.pipe'
import { JournalInterceptor } from '../journal/journal.interceptor'
import { PrismaService } from '../prisma/prisma.service'

const SECRET = 'acces-de-test'

export type Who = 'admin' | 'member'

/** `run`: last name of every fiche created, deleted at the end. */
export async function startApi(databaseUrl: string, run: string) {
  vi.stubEnv('DATABASE_URL', databaseUrl)
  vi.stubEnv('JWT_ACCESS_SECRET', SECRET)
  vi.stubEnv('JWT_REFRESH_SECRET', 'rafraichissement-de-test')
  const record = vi.spyOn(JournalInterceptor.prototype as unknown as { record: () => Promise<void> }, 'record')
  /** The journal is written after the answer: to wait for before reading it, or a slow machine would miss its last lines. */
  const journalWritten = () => Promise.all(record.mock.results.map((r) => r.value as Promise<void>))
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile()
  const app = module.createNestApplication({ logger: false })
  app.setGlobalPrefix('api')
  acceptImports(app)
  app.useGlobalPipes(createValidationPipe())
  const { httpAdapter } = app.get(HttpAdapterHost)
  app.useGlobalFilters(new ApiExceptionFilter(httpAdapter), new PrismaExceptionFilter(httpAdapter))
  await app.listen(0, '127.0.0.1')
  const base = await app.getUrl()
  const prisma = app.get(PrismaService)

  const newPerson = async (firstName = 'Test', id: string = randomUUID()) =>
    (await prisma.person.create({ data: { id, firstName, lastName: run, gender: 'F', status: 'membre', tags: [], joinedAt: new Date('2026-01-01') } })).id

  // keepAnAdmin needs a working admin even in an empty database. Hash once per test server.
  const passwordHash = await argon2.hash(randomUUID())

  /** Gives an active account to a fiche, and returns its session. Without /auth/login, which is limited per minute. */
  async function signIn(personId: string, role: Who): Promise<string> {
    const user = await prisma.user.create({ data: { email: `${run}-${personId}@exemple.fr`, role, personId, passwordHash, seesDonations: role === 'admin', seesPastoral: role === 'admin' } })
    return new JwtService().signAsync({ sub: user.id, ver: user.tokenVersion }, { secret: SECRET })
  }

  const ids = { admin: await newPerson('admin'), member: await newPerson('member') }
  const tokens = { admin: await signIn(ids.admin, 'admin'), member: await signIn(ids.member, 'member') }

  async function callAs<T = unknown>(token: string, method: string, path: string, body?: unknown) {
    // A form (a file) gives its own type.
    const form = body instanceof FormData
    const res = await fetch(`${base}/api${path}`, { method, headers: { authorization: `Bearer ${token}`, ...(!form && { 'content-type': 'application/json' }) }, body: form ? body : body === undefined ? undefined : JSON.stringify(body) })
    const text = await res.text()
    return { status: res.status, text, data: (text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text) as T }
  }

  async function stop() {
    await journalWritten()
    const people = { lastName: run }
    const users = await prisma.user.findMany({ where: { person: people }, select: { id: true } })
    const theirs = { authorId: { in: users.map((u) => u.id) } }
    await prisma.journalEntry.deleteMany({ where: theirs })
    await prisma.creation.deleteMany({ where: theirs })
    await prisma.person.deleteMany({ where: people })
    await app.close()
    record.mockRestore()
    vi.unstubAllEnvs()
  }

  return { base, prisma, ids, newPerson, signIn, journalWritten, callAs, call: <T = unknown>(who: Who, method: string, path: string, body?: unknown) => callAs<T>(tokens[who], method, path, body), stop }
}
