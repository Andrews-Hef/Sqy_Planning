/**
 * Listes déroulantes contre une vraie base : droits, retrait avec remplacement, écritures au même instant.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run list-choices.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { BootstrapData, CalendarEvent, CommunityStats, EventImportPreview, Group, ImportPreview, ListChoice, ListChoiceUses, Person, PersonList, PersonListResult, ServiceType } from '@rassemble/shared'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { PERMISSIONS } from '../access-roles/rules'
import { CHOICE_LISTS, CHOICES_MAX } from '../list-choices/rules'
import type { PrismaService } from '../prisma/prisma.service'
import { YEAR } from './future'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const START = `${YEAR}-01-06T09:00:00.000Z`

describe.skipIf(!url)('listes déroulantes, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let prisma: PrismaService
  const admin = <T = { message: string }>(method: string, path: string, body?: unknown) => api.call<T>('admin', method, path, body)
  const ok = async <T = { id: string }>(method: string, path: string, body?: unknown) => {
    const res = await admin<T>(method, path, body)
    expect(res.status, `${path} ${res.text}`).toBeLessThan(300)
    return res.data
  }
  const add = (list: string, name = randomUUID().slice(0, 8)) => ok<ListChoice>('POST', `/list-choices/${list}`, { name: `${RUN} ${name}`, color: 'pink' })
  const person = (status: string) => api.newPerson().then((id) => prisma.person.update({ where: { id }, data: { status } })).then((p) => p.id)
  const statusOf = async (id: string) => (await prisma.person.findUniqueOrThrow({ where: { id } })).status
  const csv = (...lines: string[]) => Buffer.from(lines.join('\n')).toString('base64')

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    ;({ prisma } = api)
  })
  const clean = async () => {
    const mine = { startsWith: RUN }
    await prisma.calendarEvent.deleteMany({ where: { title: mine } })
    await prisma.person.updateMany({ where: { lastName: RUN }, data: { status: 'membre' } })
    for (const table of ['group', 'serviceType', 'personList', 'membershipStatus', 'eventCategory', 'groupCategory', 'accessRole'] as const) await (prisma[table] as typeof prisma.group).deleteMany({ where: { name: mine } })
  }
  afterEach(clean)
  afterAll(() => api.stop())

  it('un membre, et un délégué qui cumule les dix droits, ne changent aucune liste', async () => {
    const personId = await api.newPerson('Délégué')
    const delegate = await api.signIn(personId, 'member')
    await prisma.user.update({ where: { personId }, data: { accessRoles: { create: { name: `${RUN} tous`, permissions: [...PERMISSIONS] } } } })
    const { id } = await add('statuses')
    const writes: [string, string, object?][] = [
      ['POST', '/list-choices/statuses', { name: `${RUN} x`, color: 'pink' }],
      ['PATCH', `/list-choices/statuses/${id}`, { name: `${RUN} x` }],
      ['POST', `/list-choices/statuses/${id}/move`, { direction: -1 }],
      ['GET', `/list-choices/statuses/${id}/uses`],
      ['DELETE', `/list-choices/statuses/${id}`],
    ]
    for (const [method, path, body] of writes) {
      expect((await api.call('member', method, path, body)).status, `${method} ${path}`).toBe(403)
      expect((await api.callAs(delegate, method, path, body)).status, `${method} ${path}`).toBe(403)
    }
  })

  it('un membre reçoit les catégories, jamais les statuts ; l’ordre, le nom et la couleur suivent les Réglages', async () => {
    const first = await add('eventCategories', 'premier')
    const second = await add('eventCategories', 'second')
    await ok('POST', `/list-choices/eventCategories/${second.id}/move`, { direction: -1, past: first.id })
    await ok('PATCH', `/list-choices/eventCategories/${first.id}`, { name: `${RUN} renommé`, color: 'teal', previous: { name: first.name, color: 'pink' } })
    const { data } = await api.call<BootstrapData>('member', 'GET', '/bootstrap')
    expect(data).not.toHaveProperty('statuses')
    expect(data.groupCategories.length).toBeGreaterThan(0)
    expect(data.eventCategories.slice(-2)).toEqual([second, { ...first, name: `${RUN} renommé`, color: 'teal' }])
    expect((await ok<BootstrapData>('GET', '/bootstrap')).statuses?.find((s) => s.id === 'visiteur')?.kept).toBeTruthy()
  })

  it('refuse un doublon, une couleur ou une liste inconnues, et plus de vingt choix', async () => {
    const { name } = await add('statuses', 'Été')
    expect(await admin('POST', '/list-choices/statuses', { name: name.replace('Été', 'ETE'), color: 'blue' })).toMatchObject({ status: 409, data: { message: `Cette liste contient déjà « ${name} ».` } })
    expect((await admin('PATCH', '/list-choices/statuses/membre', { name })).status).toBe(409)
    for (const body of [{ name: `${RUN} x`, color: 'green' }, { name: ' ', color: 'blue' }, { name: 'x'.repeat(41), color: 'blue' }]) expect((await admin('POST', '/list-choices/statuses', body)).status).toBe(400)
    for (const list of ['genres', 'constructor']) expect((await admin('POST', `/list-choices/${list}`, { name: RUN, color: 'blue' })).status).toBe(404)
    // All at once: the count holds.
    const answers = await Promise.all(Array.from({ length: CHOICES_MAX }, (_, i) => admin('POST', '/list-choices/groupCategories', { name: `${RUN} n${i}`, color: 'blue' })))
    expect(new Set(answers.map((a) => a.status))).toEqual(new Set([201, 409]))
    expect(await prisma.groupCategory.count()).toBe(CHOICES_MAX)
  })

  it('un choix dont une règle dépend se renomme mais ne se retire pas', async () => {
    const data = await ok<BootstrapData>('GET', '/bootstrap')
    for (const list of CHOICE_LISTS)
      for (const { id, name, kept } of data[list]!.filter((c) => c.kept)) expect(await admin('DELETE', `/list-choices/${list}/${id}?replacement=${data[list]!.find((c) => c.id !== id)!.id}`)).toMatchObject({ status: 409, data: { message: `« ${name} » ne peut pas être retiré. ${kept}` } })
    await ok('PATCH', '/list-choices/statuses/visiteur', { name: `${RUN} invité` })
    try {
      expect(await person('visiteur').then(statusOf)).toBe('visiteur')
      expect((await ok<CommunityStats>('GET', `/stats?from=2026-01-01&to=2026-01-31`)).statuses.find((s) => s.id === 'visiteur')?.name).toBe(`${RUN} invité`)
    } finally {
      await ok('PATCH', '/list-choices/statuses/visiteur', { name: 'Visiteur' })
    }
  })

  it('retirer un statut utilisé : annoncé, remplacé partout, listes enregistrées comprises', async () => {
    const old = await add('statuses', 'ancien')
    const next = await add('statuses', 'suivant')
    const people = [await person(old.id), await person(old.id)]
    const list = await ok('POST', '/person-lists', { name: `${RUN} liste`, criteria: { status: old.id, city: '' } })
    const path = `/list-choices/statuses/${old.id}`
    expect(await ok<ListChoiceUses>('GET', `${path}/uses`)).toEqual({ total: 3, detail: '2 fiches et 1 liste enregistrée' })

    expect(await admin('DELETE', path)).toMatchObject({ status: 400, data: { message: expect.stringContaining('2 fiches et 1 liste enregistrée. Choisissez par quoi le remplacer.') } })
    expect((await admin('DELETE', `${path}?replacement=${old.id}&confirmedLoss=3`)).status).toBe(400)
    expect((await admin('DELETE', `${path}?replacement=inconnu&confirmedLoss=3`)).status).toBe(400)
    // One more since the question was asked.
    people.push(await person(old.id))
    expect(await admin('DELETE', `${path}?replacement=${next.id}&confirmedLoss=3`)).toMatchObject({ status: 409, data: { loss: 4, message: expect.stringContaining('3 fiches') } })
    expect(await Promise.all(people.map(statusOf))).toEqual([old.id, old.id, old.id])

    expect((await admin('DELETE', `${path}?replacement=${next.id}&confirmedLoss=4`)).status).toBe(204)
    expect(await Promise.all(people.map(statusOf))).toEqual([next.id, next.id, next.id])
    const { personIds, problems } = await ok<PersonListResult>('GET', `/person-lists/${list.id}/people`)
    expect([personIds.sort(), problems]).toEqual([people.sort(), []])
    // No automatic task, no fiche left behind.
    expect((await admin('PATCH', `/people/${people[0]}`, { status: old.id })).text).toContain('le statut choisi n’existe plus')
    expect((await admin('POST', '/person-lists', { name: RUN, criteria: { status: old.id } })).text).toContain('Le statut choisi n’existe plus')
  })

  it('une liste qui cite un statut disparu le dit et ne montre personne', async () => {
    const { id } = await prisma.personList.create({ data: { name: RUN, criteria: { status: 'disparu' } } })
    expect(await ok('GET', `/person-lists/${id}/people`)).toEqual({ personIds: [], problems: [expect.stringContaining('Le statut choisi n’existe plus')] })
  })

  it('une catégorie sert aux événements et aux types de culte, un type aux groupes : tous suivent', async () => {
    const category = await add('eventCategories')
    const event = await ok<CalendarEvent>('POST', '/events', { title: RUN, category: category.id, start: START, durationMin: 60, checkInEnabled: true })
    const type = await ok<ServiceType>('POST', '/service-types', { name: RUN, defaultTime: '10:00', category: category.id })
    expect(await ok('GET', `/list-choices/eventCategories/${category.id}/uses`)).toEqual({ total: 2, detail: '1 événement et 1 type de culte' })
    expect((await admin('DELETE', `/list-choices/eventCategories/${category.id}?replacement=jeunes&confirmedLoss=2`)).status).toBe(204)
    expect((await prisma.calendarEvent.findUnique({ where: { id: event.id } }))?.category).toBe('jeunes')
    expect((await prisma.serviceType.findUnique({ where: { id: type.id } }))?.category).toBe('jeunes')
    expect((await admin('POST', '/service-types', { name: RUN, defaultTime: '10:00', category: category.id })).text).toContain('la catégorie choisie n’existe plus')

    const kind = await add('groupCategories')
    const group = await ok<Group>('POST', '/groups', { name: RUN, category: kind.id })
    expect((await admin('DELETE', `/list-choices/groupCategories/${kind.id}?replacement=maison&confirmedLoss=1`)).status).toBe(204)
    expect((await prisma.group.findUnique({ where: { id: group.id } }))?.category).toBe('maison')
  })

  it('un nom ajouté se lit dans les imports et s’écrit dans les exports', async () => {
    const status = await add('statuses', 'Ami')
    const category = await add('eventCategories', 'Concert')
    const people = await ok<ImportPreview>('POST', '/people/import/preview', { file: csv('Prénom;Nom;Statut', `Anne;${RUN};${status.name.toUpperCase()}`, `Marc;${RUN};Inconnu`) })
    expect(people.rows.map((r) => r.status)).toEqual(['ready', 'error'])
    expect(people.rows[1].errors.join()).toContain(`« ${status.name} »`)
    const events = await ok<EventImportPreview>('POST', '/events/import/preview', { file: csv('Titre;Date;Heure;Catégorie', `${RUN};06/01/${YEAR};10:00;${category.name}`) })
    expect(events.rows[0].event.category).toBe(category.id)
    await person(status.id)
    expect((await api.call('admin', 'GET', '/people/export')).text).toContain(status.name)
  })

  it('fiche créée ou changée pendant que son statut est retiré : remplacée ou refusée, jamais perdue ni en erreur 500', async () => {
    const people = await Promise.all(Array.from({ length: 4 }, () => api.newPerson()))
    for (let round = 0; round < 8; round++) {
      const { id } = await add('statuses')
      const holder = await person(id)
      const create = () => admin<Person>('POST', '/people', { firstName: 'Course', lastName: RUN, status: id, tags: [], joinedAt: '2026-01-01' })
      const [removed, left, list, ...written] = await Promise.all([
        admin('DELETE', `/list-choices/statuses/${id}?replacement=visiteur&confirmedLoss=1`),
        admin('PATCH', `/people/${holder}`, { city: 'Lyon' }),
        admin<PersonList>('POST', '/person-lists', { name: RUN, criteria: { status: id } }),
        create(),
        create(),
        ...people.map((p) => admin<Person>('PATCH', `/people/${p}`, { status: id })),
      ])
      // Refused when something was added before it: the number is no longer the one agreed to.
      expect([204, 409]).toContain(removed.status)
      expect(left.status).toBe(200)
      for (const { status } of [list, ...written]) expect([200, 201, 400]).toContain(status)
      const gone = removed.status === 204
      if (gone) expect(written.every((w) => w.status === 400)).toBe(true)
      expect(await prisma.membershipStatus.count({ where: { id } })).toBe(gone ? 0 : 1)
      expect(await prisma.person.count({ where: { lastName: RUN, status: id } })).toBe(gone ? 0 : 1 + written.filter((w) => w.status < 300).length)
      if (gone) expect(await statusOf(holder)).toBe('visiteur')
    }
  })

  it('deux choix retirés l’un pour l’autre au même instant : un seul part', async () => {
    for (let round = 0; round < 5; round++) {
      const [a, b] = [await add('statuses'), await add('statuses')]
      await person(a.id)
      await person(b.id)
      const answers = await Promise.all([admin('DELETE', `/list-choices/statuses/${a.id}?replacement=${b.id}&confirmedLoss=1`), admin('DELETE', `/list-choices/statuses/${b.id}?replacement=${a.id}&confirmedLoss=1`)])
      expect(answers.map((r) => r.status).sort()).toEqual([204, 400])
    }
  })

  it('un type de culte monte et descend, et l’ordre reçu est le même pour tous', async () => {
    const types = [await ok('POST', '/service-types', { name: `${RUN} a`, defaultTime: '10:00' }), await ok('POST', '/service-types', { name: `${RUN} b`, defaultTime: '10:00' })]
    const before = await prisma.serviceType.findMany({ where: { NOT: { name: { startsWith: RUN } } } })
    try {
      const moved = await ok<ServiceType[]>('POST', `/service-types/${types[1].id}/move`, { direction: -1, past: types[0].id })
      expect(moved.slice(-2).map((t) => t.id)).toEqual([types[1].id, types[0].id])
      expect((await api.call<BootstrapData>('member', 'GET', '/bootstrap')).data.serviceTypes).toEqual(moved)
      expect((await api.call('member', 'POST', `/service-types/${types[0].id}/move`, { direction: -1 })).status).toBe(403)
      expect((await admin('POST', '/service-types/inconnu/move', { direction: -1 })).status).toBe(404)
    } finally {
      for (const { id, sortOrder } of before) await prisma.serviceType.update({ where: { id }, data: { sortOrder } })
    }
  })
})
