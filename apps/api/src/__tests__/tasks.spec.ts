import 'reflect-metadata'
import { BadRequestException, ForbiddenException, NotFoundException, type ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { AuthUser } from '@rassemble/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { AccountsService } from '../accounts/accounts.controller'
import { RolesGuard } from '../auth/guards'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import { createValidationPipe } from '../common/validation.pipe'
import type * as db from '../generated/prisma/client'
import type { OrganizationService } from '../organization/organization.controller'
import type { PrismaService } from '../prisma/prisma.service'
import { CreateTaskDto, TasksController, TasksService, UpdateTaskDto } from '../tasks/tasks.controller'
import { creationTable } from './creations'
import { ADMIN } from './users'

const created = new Date('2026-12-01T10:00:00Z')
const EMPTY = { details: '', dueDate: null, assigneeId: null, personId: null, doneAt: null, createdAt: created }

/** Prisma leaves a column alone when it is given `undefined`. */
const given = (data: object) => Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined))

class FakeDb {
  users = [
    { id: 'u-admin', role: 'admin' },
    { id: 'u-autre', role: 'admin' },
    { id: 'u-membre', role: 'member' },
  ]
  tasks: db.Task[] = []

  task = {
    create: async ({ data }: { data: Partial<db.Task> }) => {
      const row = { id: 'nouvelle', ...EMPTY, ...given(data) } as db.Task
      this.tasks.push(row)
      return row
    },
    findUnique: async ({ where }: { where: { id: string } }) => this.tasks.find((t) => t.id === where.id) ?? null,
    update: async ({ where, data }: { where: { id: string }; data: Partial<db.Task> }) => Object.assign(this.tasks.find((t) => t.id === where.id)!, given(data)),
    updateMany: async ({ where, data }: { where: { assigneeId: string }; data: Partial<db.Task> }) => {
      for (const t of this.tasks.filter((x) => x.assigneeId === where.assigneeId)) Object.assign(t, data)
    },
    deleteMany: async ({ where }: { where: { id: string } }) => {
      const before = this.tasks.length
      this.tasks = this.tasks.filter((t) => t.id !== where.id)
      return { count: before - this.tasks.length }
    },
  }
  pathwayFollowUp = { updateMany: async () => ({ count: 0 }) }
  user = {
    count: async () => 1,
    findUnique: async ({ where }: { where: { id: string } }) => this.users.find((u) => u.id === where.id) ?? null,
    update: async ({ where, data }: { where: { id: string }; data: { role?: string } }) => Object.assign(this.users.find((u) => u.id === where.id)!, data.role && { role: data.role }),
  }
  /** The locks, and one question: is this account an admin's? */
  $queryRaw = async (_: TemplateStringsArray, id: string) => this.users.filter((u) => u.id === id && u.role === 'admin')
  creation = creationTable()
  $transaction = <T>(fn: (tx: this) => Promise<T>) => fn(this)
}

let fake: FakeDb
let service: TasksService
beforeEach(() => {
  fake = new FakeDb()
  service = new TasksService(fake as unknown as PrismaService)
})

describe('tâches', () => {
  it('se crée avec un titre seul, ou avec tout', async () => {
    expect(await service.create(ADMIN, { title: 'Appeler' })).toEqual({ id: 'nouvelle', title: 'Appeler', details: '', createdAt: created.toISOString() })
    expect(await service.create(ADMIN, { id: 't2', title: 'Écrire', details: 'Un mot', dueDate: '2026-12-24', assigneeId: 'u-autre', personId: 'p1' })).toMatchObject({
      id: 't2',
      details: 'Un mot',
      dueDate: '2026-12-24',
      assigneeId: 'u-autre',
      personId: 'p1',
    })
  })

  it('n’est confiée qu’à un admin, à la création comme ensuite', async () => {
    await service.create(ADMIN, { id: 't', title: 'Appeler' })
    for (const assigneeId of ['u-membre', 'inconnu']) {
      await expect(service.create(ADMIN, { title: 'x', assigneeId })).rejects.toThrow(BadRequestException)
      await expect(service.update('t', { assigneeId })).rejects.toThrow('administrateur')
    }
    expect(fake.tasks).toMatchObject([{ id: 't', assigneeId: null }])
  })

  it('faite puis rouverte ; faite deux fois, elle garde la première date', async () => {
    await service.create(ADMIN, { id: 't', title: 'Appeler' })
    const first = await service.update('t', { done: true })
    expect(first.doneAt).toBeDefined()
    fake.tasks[0].doneAt = created
    expect((await service.update('t', { done: true })).doneAt).toBe(created.toISOString())
    expect((await service.update('t', { done: false })).doneAt).toBeUndefined()
  })

  it('une modification ne touche que ce qu’elle contient ; null efface', async () => {
    await service.create(ADMIN, { id: 't', title: 'Appeler', details: 'Mot', dueDate: '2026-12-24', assigneeId: 'u-admin', personId: 'p1' })
    await service.update('t', { done: true })
    expect(await service.update('t', { title: 'Rappeler' })).toMatchObject({ title: 'Rappeler', details: 'Mot', dueDate: '2026-12-24', assigneeId: 'u-admin', personId: 'p1', doneAt: expect.any(String) })
    const cleared = await service.update('t', { dueDate: null, assigneeId: null, personId: null })
    expect(cleared).toMatchObject({ dueDate: undefined, assigneeId: undefined, personId: undefined })
  })

  it('404 pour une tâche inconnue', async () => {
    await expect(service.update('x', { done: true })).rejects.toThrow(NotFoundException)
    await expect(service.remove('x')).rejects.toThrow(NotFoundException)
  })
})

describe('compte rétrogradé', () => {
  const me: AuthUser = { id: 'u-admin', email: 'x@exemple.fr', role: 'admin', personId: 'p-admin' }

  it('ses tâches restent, sans personne pour les faire ; celles des autres ne changent pas', async () => {
    await service.create(ADMIN, { id: 't1', title: 'À lui', assigneeId: 'u-autre' })
    await service.create(ADMIN, { id: 't2', title: 'À moi', assigneeId: 'u-admin' })
    const accounts = new AccountsService(fake as unknown as PrismaService)
    await accounts.update(me, 'u-autre', { email: 'nouveau@exemple.fr' })
    expect(fake.tasks[0].assigneeId).toBe('u-autre')
    await accounts.update(me, 'u-autre', { role: 'member' })
    expect(fake.tasks.map((t) => [t.id, t.assigneeId])).toEqual([
      ['t1', null],
      ['t2', 'u-admin'],
    ])
  })
})

describe('requête', () => {
  const refusal = (metatype: typeof CreateTaskDto | typeof UpdateTaskDto, body: object) =>
    createValidationPipe()
      .transform(body, { type: 'body', metatype })
      .then(() => undefined, (err: BadRequestException) => (err.getResponse() as { message: string[] }).message)

  it('refuse un titre vide, une date fausse, une date avec heure et un champ inconnu', async () => {
    expect(await refusal(CreateTaskDto, { title: '   ' })).toEqual(['Le titre de la tâche est obligatoire.'])
    for (const dueDate of ['2026-02-30', '2026-12-24T10:00:00Z', '']) expect(await refusal(CreateTaskDto, { title: 'x', dueDate })).toHaveLength(1)
    expect(await refusal(CreateTaskDto, { title: 'x', doneAt: '2026-12-24' })).toEqual(['Champ non reconnu : « doneAt ».'])
    expect(await refusal(UpdateTaskDto, { id: 'autre' })).toEqual(['Champ non reconnu : « id ».'])
  })

  it('accepte un titre seul, et une modification partielle', async () => {
    expect(await refusal(CreateTaskDto, { title: 'x' })).toBeUndefined()
    expect(await refusal(UpdateTaskDto, { done: false })).toBeUndefined()
    expect(await refusal(UpdateTaskDto, { dueDate: null, assigneeId: null, personId: null })).toBeUndefined()
  })
})

describe('droits', () => {
  it.each(['create', 'update', 'remove'] as const)('%s : admins seulement', (handler) => {
    const can = (role: string) =>
      new RolesGuard(new Reflector()).canActivate({
        getHandler: () => TasksController.prototype[handler],
        getClass: () => TasksController,
        switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
      } as unknown as ExecutionContext)
    expect(() => can('member')).toThrow(ForbiddenException)
    expect(can('admin')).toBe(true)
  })

  it('/bootstrap : rien pour un membre, même sur lui, et la table n’est pas lue', async () => {
    const read: string[] = []
    const prisma = new Proxy(
      {},
      {
        get: (_, table: string) => ({
          findMany: async () => {
            read.push(table)
            return table === 'task' ? [{ id: 't', title: 'TITRE-PRIVE', ...EMPTY, details: 'DETAIL-PRIVE', personId: 'p1' }] : []
          },
          groupBy: async () => [],
        }),
      },
    ) as unknown as PrismaService
    const load = (role: 'admin' | 'member') =>
      new BootstrapService(prisma, { get: async () => ({}) } as unknown as OrganizationService).load({ id: 'u1', personId: 'p1', email: 'x@exemple.fr', role })

    const member = await load('member')
    expect('tasks' in member).toBe(false)
    expect(JSON.stringify(member)).not.toContain('PRIVE')
    expect(read).not.toContain('task')
    expect((await load('admin')).tasks).toMatchObject([{ title: 'TITRE-PRIVE', details: 'DETAIL-PRIVE', personId: 'p1' }])
  })
})
