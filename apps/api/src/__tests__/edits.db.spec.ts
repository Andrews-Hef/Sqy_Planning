/**
 * Deux admins modifient la même chose, contre une vraie base et par les routes (common/previous.ts).
 * Ignoré sans TEST_DATABASE_URL (la CI n'a pas de base). La base doit être migrée ; ce que le test change est remis ou effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run edits.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { AccessRole, CustomField, CustomValue, CustomValueInput, Group, GroupLink, Household, Organization, Person, PublicPageSettings, Resource, ServiceType, Song, Task, Team } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Organization as OrganizationRow, PublicPage } from '../generated/prisma/client'
import { toCustomValue } from '../people/custom-fields'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const text = (t: string) => ({ type: 'couplet', text: `Paroles inventées ${t}` })
const step = (title: string) => ({ kind: 'item', title, durationMin: 5 })

describe.skipIf(!url)('modifications croisées, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let page: PublicPage | null
  let church: OrganizationRow | null
  const send = <T>(method: string, path: string, body?: unknown) => api.call<T>('admin', method, path, body)

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    page = await api.prisma.publicPage.findUnique({ where: { id: 1 } })
    church = await api.prisma.organization.findUnique({ where: { id: 1 } })
  })
  afterAll(async () => {
    await api.prisma.accessRole.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.prisma.song.deleteMany({ where: { title: { startsWith: RUN } } })
    await api.prisma.team.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.prisma.serviceType.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.prisma.customField.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.prisma.task.deleteMany({ where: { title: { startsWith: RUN } } })
    await api.prisma.resource.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.prisma.group.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.prisma.household.deleteMany({ where: { name: { startsWith: RUN } } })
    if (church) await api.prisma.organization.update({ where: { id: 1 }, data: { phone: church.phone, city: church.city } })
    if (page) await api.prisma.publicPage.update({ where: { id: 1 }, data: { schedule: page.schedule, links: page.links as object[] } })
    else await api.prisma.publicPage.deleteMany()
    await api.stop()
  })

  /** Each case: what is edited, one of its fields and what two admins make of it, and another field changed meanwhile. */
  const cases: [string, () => Promise<{ path: string; opened: object }>, string, unknown, unknown, object][] = [
    ['droits d’un rôle', async () => accessRole(), 'permissions', ['songs', 'teams'], ['planning'], { name: `${RUN} renommé` }],
    ['paroles d’un chant', async () => song(), 'sections', [text('A'), text('B')], [text('A corrigé')], { author: 'Auteur inventé' }],
    ['liens d’un chant', async () => song(), 'links', [{ label: 'Vidéo', url: 'https://exemple.fr/v' }], [{ label: 'Partition', url: 'https://exemple.fr/p' }], { ccli: '123' }],
    ['modèle de déroulé', async () => type(), 'template', [step('Accueil'), step('Prière')], [step('Accueil')], { defaultTime: '18:00' }],
    ['choix d’un champ personnalisé', async () => field(), 'options', [{ name: 'Rouge' }, { name: 'Vert' }], [{ name: 'Rouge' }, { name: 'Bleu' }], { name: `${RUN} renommé` }],
    ['étiquettes d’une fiche', async () => person(), 'tags', [`${RUN} a`], [`${RUN} b`], { notes: 'Suivi inventé' }],
    ['postes d’une équipe', async () => team(), 'positions', ['Chant', 'Basse'], ['Batterie'], { tag: `${RUN} b` }],
    ['liens de la page publique', async () => publicPage(), 'links', [{ label: RUN, url: 'https://exemple.fr/a' }], [{ label: RUN, url: 'https://exemple.fr/b' }], { schedule: RUN }],
    ['détail d’une tâche', async () => task(), 'details', 'Mot A', 'Mot B', { title: `${RUN} renommée` }],
    ['date limite d’une tâche', async () => task(), 'dueDate', '2027-01-05', '2027-01-06', { details: 'Mot' }],
    ['description d’une salle', async () => room(), 'description', 'Étage 1', 'Étage 2', { capacity: 40 }],
    ['téléphone de l’église', async () => organization(), 'phone', '00 00 00 00 01', '00 00 00 00 02', { city: RUN }],
    ['description d’un groupe', async () => group(), 'description', 'Texte A', 'Texte B', { schedule: 'Le mardi' }],
    ['adresse d’un lien de groupe', async () => groupLink(), 'url', 'https://exemple.fr/a', 'https://exemple.fr/b', { note: 'Note' }],
  ]
  const task = async () => {
    const { data } = await send<Task>('POST', '/tasks', { title: `${RUN} tâche` })
    return { path: `/tasks/${data.id}`, opened: data }
  }
  const room = async () => {
    const { data } = await send<Resource>('POST', '/resources', { name: `${RUN} salle`, kind: 'room' })
    return { path: `/resources/${data.id}`, opened: data }
  }
  const organization = async () => ({ path: '/organization', opened: (await send<Organization>('PATCH', '/organization', { phone: '' })).data })
  const group = async () => {
    const { data } = await send<Group>('POST', '/groups', { name: `${RUN} groupe`, category: 'maison' })
    return { path: `/groups/${data.id}`, opened: data }
  }
  const groupLink = async () => {
    const { path } = await group()
    const { data } = await send<GroupLink>('POST', `${path}/links`, { title: `${RUN} lien`, url: 'https://exemple.fr/x' })
    return { path: `${path}/links/${data.id}`, opened: data }
  }
  const accessRole = async () => {
    const { data } = await send<AccessRole>('POST', '/access-roles', { name: `${RUN} louange`, permissions: ['songs'] })
    return { path: `/access-roles/${data.id}`, opened: data }
  }
  const song = async () => {
    const { data } = await send<Song>('POST', '/songs', { title: `${RUN} chant`, sections: [text('A')] })
    return { path: `/songs/${data.id}`, opened: data }
  }
  const type = async () => {
    const { data } = await send<ServiceType>('POST', '/service-types', { name: `${RUN} type`, defaultTime: '10:00', template: [step('Accueil')] })
    return { path: `/service-types/${data.id}`, opened: data }
  }
  const field = async () => {
    const { data } = await send<CustomField>('POST', '/custom-fields', { name: `${RUN} couleur`, type: 'choice', options: [{ name: 'Rouge' }] })
    return { path: `/custom-fields/${data.id}`, opened: data }
  }
  const person = async () => {
    const path = `/people/${await api.newPerson()}`
    return { path, opened: (await send<Person>('PATCH', path, {})).data }
  }
  const team = async () => {
    const { data } = await send<Team>('POST', '/teams', { name: `${RUN} équipe`, positions: ['Chant'], serviceTypeIds: [] })
    return { path: `/teams/${data.id}`, opened: data }
  }
  const publicPage = async () => ({ path: '/public-page', opened: (await send<PublicPageSettings>('PATCH', '/public-page', { links: [] })).data })

  it.each(cases)('%s : le second enregistrement est refusé, le premier reste entier', async (_, create, list, first, second, other) => {
    const { path, opened } = await create()
    // An empty field is absent from what the API sends: the form sends null.
    const before = (field: string) => ({ [field]: (opened as Record<string, unknown>)[field] ?? null })
    const previous = before(list)
    const saved = await send<Record<string, unknown>>('PATCH', path, { [list]: first, previous })
    expect(saved.status).toBe(200)

    const late = await send<{ message: string }>('PATCH', path, { [list]: second, previous })
    expect(late).toMatchObject({ status: 409, data: { message: expect.stringContaining('Quelqu’un d’autre') } })

    // The first answer was lost: the same admin sends the same thing again.
    const again = await send<Record<string, unknown>>('PATCH', path, { [list]: first, previous })
    expect(again.status, again.text).toBe(200)
    saved.data = again.data

    // Another field, from the same old screen: both changes are kept.
    const [field] = Object.keys(other)
    const merged = await send<Record<string, unknown>>('PATCH', path, { ...other, previous: before(field) })
    expect(merged).toMatchObject({ status: 200, data: other })
    expect(merged.data[list]).toEqual(saved.data[list])
    // Opened again, the form can replace the list.
    expect((await send('PATCH', path, { [list]: second, previous: { [list]: saved.data[list] } })).status).toBe(200)
  })

  it('nom d’un foyer : même règle', async () => {
    const { data } = await send<Household>('POST', '/households', { name: `${RUN} foyer`, members: [{ personId: await api.newPerson(), role: 'adulte' }] })
    const rename = (name: string, before: string) => send<{ name: string }>('PATCH', `/households/${data.id}`, { name, previous: { name: before } })
    expect((await rename(`${RUN} foyer A`, data.name)).status).toBe(200)
    expect((await rename(`${RUN} foyer B`, data.name)).status).toBe(409)
    expect((await rename(`${RUN} foyer A`, data.name)).status).toBe(200)
    // Saved without any change.
    expect(await send('PATCH', `/households/${data.id}`, { previous: {} })).toMatchObject({ status: 200, data: { name: `${RUN} foyer A` } })
    expect((await rename('  ', `${RUN} foyer A`)).status).toBe(400)
  })

  it('même champ d’une tâche ou d’une salle au même instant : un seul passe', async () => {
    for (let round = 0; round < 5; round++)
      for (const [create, field] of [[task, 'details'], [room, 'description']] as const) {
        const { path } = await create()
        const answers = await Promise.all(['A', 'B', 'C'].map((text) => send('PATCH', path, { [field]: text, previous: { [field]: '' } })))
        expect(answers.map((a) => a.status).sort()).toEqual([200, 409, 409])
      }
  })

  it('grille d’un arrangement : même règle', async () => {
    const { path, opened } = await song()
    const arrangement = (opened as Song).arrangements[0]
    const edit = (body: object) => send<Song>('PATCH', `${path}/arrangements/${arrangement.id}`, body)
    expect((await edit({ chart: 'Sol Ré', previous: { chart: '' } })).status).toBe(200)
    expect((await edit({ chart: 'La Mi', previous: { chart: '' } })).status).toBe(409)
    const merged = await edit({ tempo: 80, previous: { tempo: null } })
    expect(merged.data.arrangements[0]).toMatchObject({ chart: 'Sol Ré', tempo: 80 })
  })

  it('champ vidé d’une fiche, responsable d’une équipe : même règle', async () => {
    const { path } = await person()
    const edit = (notes: string | null, before: string | null) => send('PATCH', path, { notes, previous: { notes: before } })
    expect((await edit('Suivi A', null)).status).toBe(200)
    expect((await edit('Suivi B', null)).status).toBe(409)
    expect(await edit(null, 'Suivi A')).toMatchObject({ status: 200 })

    const { path: teamPath } = await team()
    const lead = (leaderId: string | null, before: string | null) => send('PATCH', teamPath, { leaderId, previous: { leaderId: before } })
    expect((await lead(api.ids.admin, null)).status).toBe(200)
    expect((await lead(api.ids.member, null)).status).toBe(409)
    expect((await lead(null, api.ids.admin)).status).toBe(200)
  })

  /** One value of each type, and what a second admin would put instead. */
  const values: [CustomField['type'], (options: string[]) => [CustomValue, CustomValue]][] = [
    ['text', () => ['Graphiste', 'Cuisinière']],
    ['date', () => ['2026-02-01', '2026-03-01']],
    ['boolean', () => [false, true]],
    ['choice', ([a, b]) => [a, b]],
  ]
  const newField = async (type: CustomField['type'] = 'text') =>
    (await send<CustomField>('POST', '/custom-fields', { name: `${RUN} ${randomUUID().slice(0, 8)}`, type, ...(type === 'choice' && { options: [{ name: 'A' }, { name: 'B' }] }) })).data
  /** A fiche, and how to save custom values with it, or anything else. */
  const fiche = async () => {
    const id = await api.newPerson()
    const edit = (customValues: CustomValueInput[], more: object = {}) => send<{ message: string }>('PATCH', `/people/${id}`, { ...more, customValues })
    const held = async () => Object.fromEntries((await api.prisma.customValue.findMany({ where: { personId: id } })).map((v) => [v.fieldId, toCustomValue(v)]))
    return { id, edit, held }
  }
  const REFUSED = { status: 409, data: { message: expect.stringContaining('Quelqu’un d’autre') } }

  it.each(values)('champ personnalisé (%s) : rempli, changé ou vidé entre-temps, le second est refusé', async (type, pick) => {
    const { id: fieldId, options } = await newField(type)
    const [first, second] = pick(options.map((o) => o.id))
    const { edit, held } = await fiche()

    // Both opened the form while the field was empty.
    expect((await edit([{ fieldId, value: first, previous: null }])).status).toBe(200)
    expect(await edit([{ fieldId, value: second, previous: null }])).toMatchObject(REFUSED)
    expect(await held()).toEqual({ [fieldId]: first })
    // The first answer was lost: sent again.
    expect((await edit([{ fieldId, value: first, previous: null }])).status).toBe(200)

    // Both opened it with the first value: one changes it, the other empties it.
    expect((await edit([{ fieldId, value: second, previous: first }])).status).toBe(200)
    expect(await edit([{ fieldId, value: null, previous: first }])).toMatchObject(REFUSED)
    expect(await held()).toEqual({ [fieldId]: second })

    // Emptied (twice: a lost answer), then changed from an old screen.
    for (let i = 0; i < 2; i++) expect((await edit([{ fieldId, value: null, previous: second }])).status).toBe(200)
    expect(await edit([{ fieldId, value: first, previous: second }])).toMatchObject(REFUSED)
    expect(await held()).toEqual({})
  })

  it('champs personnalisés : un refus n’enregistre rien d’autre, deux champs différents sont gardés', async () => {
    const [a, b] = [(await newField()).id, (await newField()).id]
    const { id, edit, held } = await fiche()
    expect((await edit([{ fieldId: a, value: 'A1', previous: null }])).status).toBe(200)

    const late = await edit([{ fieldId: b, value: 'B2', previous: null }, { fieldId: a, value: 'A2', previous: null }], { city: 'Ville inventée', previous: { city: '' } })
    expect(late).toMatchObject(REFUSED)
    expect(await held()).toEqual({ [a]: 'A1' })
    expect((await api.prisma.person.findUniqueOrThrow({ where: { id } })).city).toBe('')

    // A refused column of the fiche leaves the values alone too.
    expect(await edit([{ fieldId: b, value: 'B2', previous: null }], { city: 'x', previous: { city: 'autre' } })).toMatchObject(REFUSED)
    expect(await held()).toEqual({ [a]: 'A1' })

    expect((await edit([{ fieldId: b, value: 'B2', previous: null }], { city: 'Ville inventée', previous: { city: '' } })).status).toBe(200)
    expect(await held()).toEqual({ [a]: 'A1', [b]: 'B2' })
    // Without `previous`, the value is replaced.
    expect((await edit([{ fieldId: a, value: 'A3' }])).status).toBe(200)
    expect(await held()).toEqual({ [a]: 'A3', [b]: 'B2' })
  })

  it('champ personnalisé supprimé entre-temps : refusé, et rien d’autre n’est enregistré', async () => {
    const [gone, kept] = [(await newField()).id, (await newField()).id]
    const { id, edit, held } = await fiche()
    expect((await edit([{ fieldId: gone, value: 'x', previous: null }])).status).toBe(200)
    expect((await send('DELETE', `/custom-fields/${gone}`)).status).toBe(204)
    for (const value of ['y', null])
      expect(await edit([{ fieldId: kept, value: 'k', previous: null }, { fieldId: gone, value, previous: 'x' }], { city: 'z' })).toMatchObject({ status: 409, data: { message: expect.stringContaining('supprimé') } })
    expect(await held()).toEqual({})
    expect((await api.prisma.person.findUniqueOrThrow({ where: { id } })).city).toBe('')
  })

  it('même champ personnalisé au même instant : un seul passe', async () => {
    const { id: fieldId } = await newField()
    for (let round = 0; round < 10; round++) {
      const { edit } = await fiche()
      const answers = await Promise.all(['B', 'C', 'D'].map((value) => edit([{ fieldId, value, previous: null }])))
      expect(answers.map((a) => a.status).sort()).toEqual([200, 409, 409])
    }
  })

  it('deux enregistrements au même instant : un seul passe', async () => {
    for (let round = 0; round < 10; round++) {
      const { path } = await song()
      const answers = await Promise.all(['B', 'C', 'D'].map((t) => send('PATCH', path, { sections: [text(t)], previous: { sections: [text('A')] } })))
      expect(answers.map((a) => a.status).sort()).toEqual([200, 409, 409])
    }
  })

  it('sans `previous`, la liste est remplacée ; un `previous` illisible est refusé', async () => {
    const { path } = await song()
    expect((await send('PATCH', path, { sections: [text('B')] })).status).toBe(200)
    for (const previous of [null, 'texte', 3]) expect((await send('PATCH', path, { title: `${RUN} x`, previous })).status).toBe(400)
  })
})
