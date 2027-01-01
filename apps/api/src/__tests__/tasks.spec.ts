import 'reflect-metadata'
import { BadRequestException, ForbiddenException, NotFoundException, type ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { AuthUser } from '@rassemble/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountsService } from '../accounts/accounts.controller'
import { RolesGuard } from '../auth/guards'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import { HistoryController } from '../bootstrap/history.controller'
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
  automation = { updateMany: async () => ({ count: 0 }) }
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

  it('deux admins : le même champ est refusé, deux champs différents sont gardés, cocher passe toujours', async () => {
    await service.create(ADMIN, { id: 't', title: 'Appeler', dueDate: '2026-12-24' })
    await service.update('t', { dueDate: '2026-12-26', previous: { dueDate: '2026-12-24' } })
    await expect(service.update('t', { title: 'Écrire', dueDate: null, previous: { title: 'Appeler', dueDate: '2026-12-24' } })).rejects.toThrow('Quelqu’un d’autre')
    expect(fake.tasks[0].title).toBe('Appeler')
    expect(await service.update('t', { done: true })).toMatchObject({ doneAt: expect.any(String) })
    expect(await service.update('t', { details: 'Mot', previous: { details: '' } })).toMatchObject({ title: 'Appeler', details: 'Mot', dueDate: '2026-12-26', doneAt: expect.any(String) })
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

  it('/bootstrap : rien pour un membre, et seules les tâches ouvertes pour un admin', async () => {
    const open = { id: 't', title: 'TITRE-PRIVE', ...EMPTY, details: 'DETAIL-PRIVE', personId: 'p1' }
    const done = { ...open, id: 'terminee', doneAt: created }
    const task = {
      findMany: vi.fn(async ({ where }: { where?: { doneAt: null } }) =>
        [open, done].filter((t) => !where || t.doneAt === where.doneAt)),
    }
    const prisma = new Proxy(
      { task },
      { get: (tables, table) => table === '$queryRaw' ? async () => [] : table === 'task' ? tables.task : { findMany: async () => [], groupBy: async () => [] } },
    ) as unknown as PrismaService
    const load = (role: 'admin' | 'member') =>
      new BootstrapService(prisma, { get: async () => ({}) } as unknown as OrganizationService).load({ id: 'u1', personId: 'p1', email: 'x@exemple.fr', role })

    const member = await load('member')
    expect('tasks' in member).toBe(false)
    expect(JSON.stringify(member)).not.toContain('PRIVE')
    expect(task.findMany).not.toHaveBeenCalled()
    expect((await load('admin')).tasks).toMatchObject([{ id: 't', title: 'TITRE-PRIVE', details: 'DETAIL-PRIVE', personId: 'p1' }])
    expect(task.findMany).toHaveBeenCalledExactlyOnceWith({ where: { doneAt: null }, orderBy: { createdAt: 'asc' } })
  })

  it('/history/tasks : toutes les tâches, dans l’ordre de création et au format habituel', async () => {
    const completed = {
      id: 'terminee',
      title: 'Rappeler',
      ...EMPTY,
      doneAt: created,
      createdAt: new Date('2026-11-30T10:00:00Z'),
      dueDate: new Date('2026-12-01T00:00:00Z'),
      assigneeId: 'u1',
      personId: 'p1',
      details: 'Note',
    }
    const open = { id: 'ouverte', title: 'Écrire', ...EMPTY }
    const findMany = vi.fn(async () => [completed, open])
    const history = new HistoryController({ task: { findMany } } as unknown as PrismaService)

    expect(await history.tasks()).toEqual({
      tasks: [
        {
          id: 'terminee', title: 'Rappeler', details: 'Note', dueDate: '2026-12-01', assigneeId: 'u1', personId: 'p1',
          createdAt: '2026-11-30T10:00:00.000Z', doneAt: '2026-12-01T10:00:00.000Z',
        },
        { id: 'ouverte', title: 'Écrire', details: '', createdAt: '2026-12-01T10:00:00.000Z' },
      ],
    })
    expect(findMany).toHaveBeenCalledExactlyOnceWith({ orderBy: { createdAt: 'asc' } })
    findMany.mockResolvedValueOnce([])
    expect(await history.tasks()).toEqual({ tasks: [] })
  })
})
