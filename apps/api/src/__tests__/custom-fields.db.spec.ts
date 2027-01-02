/**
 * Champs personnalisés contre une vraie base : droits d'un membre, écritures au même instant, suppressions.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run custom-fields.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { BootstrapData, CustomField, ImportPreview, ImportResult, PersonListResult } from '@rassemble/shared'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { PrismaService } from '../prisma/prisma.service'
import { startApi, type Who } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`

const MERGE_CHOICES = { firstName: 'kept', lastName: 'kept', gender: 'kept', email: 'kept', phone: 'kept', address: 'kept', city: 'kept', birthdate: 'kept', status: 'kept', joinedAt: 'kept', tags: 'both', notes: 'both' }

describe.skipIf(!url)('champs personnalisés, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let prisma: PrismaService
  let ids: typeof api.ids
  const call = <T = unknown>(who: Who, method: string, path: string, body?: unknown) => api.call<T>(who, method, path, body)
  const newPerson = (firstName?: string) => api.newPerson(firstName)
  const createField = async (name: string, more: object = { type: 'text' }) => {
    const { status, data } = await call<CustomField>('admin', 'POST', '/custom-fields', { name: `${RUN} ${name}`, ...more })
    expect(status).toBe(201)
    return data
  }
  const fill = (personId: string, fieldId: string, value: unknown) => call('admin', 'PATCH', `/people/${personId}`, { customValues: [{ fieldId, value }] })
  const csv = (text: string) => Buffer.from(text).toString('base64')
  const valuesOf = (personId: string) => prisma.customValue.findMany({ where: { personId } })

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    ;({ prisma, ids } = api)
  })
  const clean = async () => {
    await prisma.customField.deleteMany({ where: { name: { startsWith: RUN } } })
    await prisma.personList.deleteMany({ where: { name: RUN } })
  }
  const createList = async (custom: object[]) => {
    const { status, data } = await call<{ id: string }>('admin', 'POST', '/person-lists', { name: RUN, criteria: { custom } })
    expect(status).toBe(201)
    return data.id
  }
  const open = async (list: string) => (await call<PersonListResult>('admin', 'GET', `/person-lists/${list}/people`)).data
  afterEach(clean)
  afterAll(() => api.stop())

  it('un membre ne reçoit rien, sauf ses propres valeurs dans ses données', async () => {
    const secret = await createField('NOM-A')
    const unfilled = await createField('NOM-B')
    await fill(ids.member, secret.id, 'VALEUR-MEMBRE')
    await fill(ids.admin, unfilled.id, 'VALEUR-AUTRUI')
    const list = await createList([{ fieldId: secret.id, contains: 'VALEUR-LISTE' }])

    const bootstrap = await call<BootstrapData>('member', 'GET', '/bootstrap')
    expect(bootstrap.status).toBe(200)
    expect(bootstrap.text).not.toMatch(/NOM-|VALEUR-|custom|personLists/i)

    const refused = [
      await call('member', 'POST', '/custom-fields', { name: `${RUN} NOM-A`, type: 'text' }),
      await call('member', 'PATCH', `/custom-fields/${secret.id}`, { name: 'x' }),
      await call('member', 'POST', `/custom-fields/${secret.id}/move`, { direction: 1 }),
      await call('member', 'DELETE', `/custom-fields/${secret.id}`),
      await call('member', 'PATCH', `/people/${ids.member}`, { customValues: [{ fieldId: secret.id, value: 'x' }] }),
      await call('member', 'GET', `/people/${ids.member}/data`),
      await call('member', 'GET', '/people/export'),
      await call('member', 'GET', `/person-lists/${list}/people`),
      await call('member', 'GET', '/people/import/template'),
      await call('member', 'POST', '/people/import/preview', { file: csv('Prénom;Nom\nA;B') }),
      await call('member', 'POST', '/people/import', { file: csv('Prénom;Nom\nA;B'), mapping: { firstName: 0, lastName: 1 } }),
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
    await api.journalWritten()
    const lines = await prisma.journalEntry.findMany({ where: { objectId: { in: [field.id, ids.member] } } })
    expect(lines.map((l) => l.type)).toEqual(expect.arrayContaining(['customField', 'person']))
    expect(JSON.stringify(lines, (_, v) => (typeof v === 'bigint' ? String(v) : v))).not.toMatch(/VALEUR|Journal/)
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
    for (let round = 0; round < 5; round++) {
      const [kept, absorbed, deleted] = [await newPerson(), await newPerson(), await newPerson()]
      const answers = await Promise.all([
        fill(kept, field.id, 'K1'),
        fill(kept, field.id, 'K2'),
        fill(absorbed, field.id, 'A'),
        call('admin', 'POST', `/people/${kept}/merge`, { absorbedId: absorbed, choices: MERGE_CHOICES, customChoices: [{ fieldId: field.id, source: 'kept' }] }),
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

  it('plusieurs choix : enregistrés, relus, comparés sans ordre, retirés, listés, et rendus à la personne', async () => {
    const field = await createField('Langues', { type: 'choices', options: [{ name: 'Français' }, { name: 'Créole' }, { name: 'Anglais' }] })
    const [fr, cr, en] = field.options.map((o) => o.id)
    const id = ids.member
    const edit = (value: unknown, previous: unknown) => call('admin', 'PATCH', `/people/${id}`, { customValues: [{ fieldId: field.id, value, previous }] })
    const held = async () => (await call<BootstrapData>('admin', 'GET', '/bootstrap')).data.customValues!.find((v) => v.fieldId === field.id)?.value

    expect((await edit([en, fr], null)).status).toBe(200)
    expect(await held()).toEqual([en, fr].sort())
    // Same choices in another order: nothing changed in between.
    expect((await edit([cr, fr], [fr, en].sort().reverse())).status).toBe(200)
    expect((await edit([en], [en, fr])).status).toBe(409)
    expect(await held()).toEqual([cr, fr].sort())
    expect((await edit([en, randomUUID()], [cr, fr])).status).toBe(400)
    expect((await edit(fr, [cr, fr])).status).toBe(400)
    expect((await call<{ champsPersonnalises: unknown }>('member', 'GET', '/me/data')).data.champsPersonnalises).toEqual([{ champ: field.name, valeur: 'Français, Créole' }])

    // A list: at least one of the choices asked for.
    expect((await open(await createList([{ fieldId: field.id, options: [en, cr] }]))).personIds).toEqual([id])
    expect((await open(await createList([{ fieldId: field.id, options: [en] }]))).personIds).toEqual([])

    const refused = await call('admin', 'PATCH', `/custom-fields/${field.id}`, { options: field.options.filter((o) => o.id !== cr) })
    expect(refused).toMatchObject({ status: 409, text: expect.stringContaining('« Créole » (1 fiche)') })
    expect((await call('admin', 'PATCH', `/custom-fields/${field.id}`, { options: field.options.filter((o) => o.id !== en) })).status).toBe(200)

    expect((await edit([], [cr, fr])).status).toBe(200)
    expect(await valuesOf(id)).toEqual([])
    await fill(id, field.id, [fr, cr])
    expect((await call('admin', 'DELETE', `/custom-fields/${field.id}`)).status).toBe(204)
    expect(await prisma.customValueChoice.count({ where: { fieldId: field.id } })).toBe(0)
  })

  it('plusieurs choix : la fusion garde ceux de la fiche choisie', async () => {
    const field = await createField('Langues', { type: 'choices', options: [{ name: 'A' }, { name: 'B' }] })
    const [a, b] = field.options.map((o) => o.id)
    const [kept, absorbed] = [await newPerson(), await newPerson()]
    await fill(kept, field.id, [a])
    await fill(absorbed, field.id, [a, b])
    const merge = (more: object) => call('admin', 'POST', `/people/${kept}/merge`, { absorbedId: absorbed, choices: MERGE_CHOICES, ...more })
    expect((await merge({})).status).toBe(409)
    expect((await merge({ customChoices: [{ fieldId: field.id, source: 'absorbed' }] })).status).toBe(200)
    expect((await prisma.customValueChoice.findMany({ where: { fieldId: field.id } })).map((c) => [c.personId, c.optionId]).sort()).toEqual([[kept, a], [kept, b]].sort())
  })

  it('import : l’export d’une fiche réimporté redonne ses valeurs, sans créer de champ ni de choix', async () => {
    const text = await createField('=texte')
    const date = await createField('Né à l’église le', { type: 'date' })
    const flag = await createField('Oui-non', { type: 'boolean' })
    const choice = await createField('Choix', { type: 'choice', options: [{ name: 'Été' }, { name: '-A' }] })
    const id = await newPerson('Aller-retour')
    const sent = { [text.id]: "'=çà ; \"dit\"", [date.id]: '2031-02-01', [flag.id]: false, [choice.id]: choice.options[1].id }
    expect((await call('admin', 'PATCH', `/people/${id}`, { customValues: Object.entries(sent).map(([fieldId, value]) => ({ fieldId, value })) })).status).toBe(200)

    const read = async (personId: string) => (await valuesOf(personId)).map(({ personId: _p, ...v }) => v).sort((a, b) => a.fieldId.localeCompare(b.fieldId))
    const before = await read(id)
    expect(before).toHaveLength(4)
    const exported = (await call<string>('admin', 'GET', '/people/export')).text.split('\r\n')
    const file = csv([exported[0], exported.find((l) => l.includes('Aller-retour'))].join('\r\n'))
    const counts = async () => [await prisma.customField.count(), await prisma.customFieldOption.count()]
    const definitions = await counts()

    // While the fiche exists it is a probable duplicate: skipped, and never changed.
    await fill(id, text.id, 'changé depuis')
    const { mapping } = (await call<ImportPreview>('admin', 'POST', '/people/import/preview', { file })).data
    expect((await call('admin', 'POST', '/people/import', { file, mapping })).status).toBe(400)
    expect((await valuesOf(id)).find((v) => v.fieldId === text.id)?.text).toBe('changé depuis')

    await call('admin', 'DELETE', `/people/${id}`)
    expect((await call<ImportResult>('admin', 'POST', '/people/import', { file, mapping })).data).toEqual({ created: 1, skippedDuplicates: 0 })
    const back = await prisma.person.findFirstOrThrow({ where: { lastName: RUN, firstName: 'Aller-retour' } })
    expect(await read(back.id)).toEqual(before)
    expect(await counts()).toEqual(definitions)
  })

  it('import : une valeur refusée donne sa raison dans l’aperçu, et rien n’est créé', async () => {
    const choice = await createField('Choix', { type: 'choice', options: [{ name: 'A' }] })
    const file = csv(`Prénom;Nom;Genre;${choice.name}\nImport1;${RUN};F;A\nImport2;${RUN};F;B\n`)
    const preview = (await call<ImportPreview>('admin', 'POST', '/people/import/preview', { file })).data
    expect(preview.rows.map((r) => r.errors)).toEqual([[], [`${choice.name} : ce choix ne figure pas dans la liste du champ.`]])
    expect(await call('admin', 'POST', '/people/import', { file, mapping: preview.mapping })).toMatchObject({ status: 400, text: expect.stringContaining('ligne 3') })
    expect(await prisma.person.count({ where: { firstName: { startsWith: 'Import' }, lastName: RUN } })).toBe(0)
    expect(await prisma.customFieldOption.count({ where: { fieldId: choice.id } })).toBe(1)
  })

  it('import pendant la suppression du champ ou d’un choix : tout ou rien, jamais d’erreur 500', async () => {
    const outcomes = new Set<number>()
    for (let round = 0; round < 10; round++) {
      const field = await createField(`import ${round}`, { type: 'choice', options: [{ name: 'A' }, { name: 'B' }] })
      const lines = Array.from({ length: 50 }, (_, i) => `Course${round}-${i};${RUN};F;A`)
      const request = { file: csv(`Prénom;Nom;Genre;Choix\n${lines.join('\n')}\n`), mapping: { firstName: 0, lastName: 1, gender: 2, [`custom:${field.id}`]: 3 } }
      const byChoice = round % 2 === 0
      const change = () => (byChoice ? call('admin', 'PATCH', `/custom-fields/${field.id}`, { options: [field.options[1]] }) : call('admin', 'DELETE', `/custom-fields/${field.id}`))
      // Each one starts first in turn.
      const importFirst = round % 4 < 2
      const sent = importFirst ? [call('admin', 'POST', '/people/import', request), change()] : [change(), call('admin', 'POST', '/people/import', request)]
      const [imported, changed] = importFirst ? await Promise.all(sent) : (await Promise.all(sent)).reverse()
      outcomes.add(imported.status)
      const created = await prisma.person.findMany({ where: { lastName: RUN, firstName: { startsWith: `Course${round}-` } }, include: { customValues: true } })
      if (imported.status === 201) {
        expect(created).toHaveLength(50)
        // A used choice cannot be removed; a deleted field takes its values with it.
        expect(changed.status).toBe(byChoice ? 409 : 204)
        for (const p of created) expect(p.customValues).toHaveLength(byChoice ? 1 : 0)
      } else {
        expect(imported.status).toBe(byChoice ? 400 : 409)
        expect(created).toEqual([])
      }
    }
    expect([...outcomes]).not.toContain(500)
  })

  it('liste : suit les fiches à chaque ouverture ; champ ou choix supprimé, un message et aucune fiche', async () => {
    const field = await createField('Liste', { type: 'choice', options: [{ name: 'A' }, { name: 'B' }] })
    const [a, b] = field.options
    const id = await newPerson()
    const list = await createList([{ fieldId: field.id, options: [a.id, b.id] }])
    expect(await open(list)).toEqual({ personIds: [], problems: [] })
    await fill(id, field.id, a.id)
    expect(await open(list)).toEqual({ personIds: [id], problems: [] })

    expect((await call('admin', 'PATCH', `/custom-fields/${field.id}`, { options: [a] })).status).toBe(200)
    expect(await open(list)).toEqual({ personIds: [], problems: [expect.stringContaining('un des choix demandés n’existe plus')] })
    await call('admin', 'DELETE', `/custom-fields/${field.id}`)
    expect(await open(list)).toEqual({ personIds: [], problems: [expect.stringContaining('n’existe plus')] })
    expect((await call('admin', 'GET', `/people/export?list=${list}`)).status).toBe(409)
    expect((await call('admin', 'POST', '/person-lists', { name: RUN, criteria: { custom: [{ fieldId: field.id, empty: true }] } })).status).toBe(400)
  })

  it('liste « vide » ouverte pendant la suppression du champ : jamais élargie à toutes les fiches', async () => {
    const filled = await Promise.all(Array.from({ length: 5 }, () => newPerson()))
    for (let round = 0; round < 10; round++) {
      const field = await createField(`vide ${round}`)
      for (const id of filled) await fill(id, field.id, 'x')
      const list = await createList([{ fieldId: field.id, empty: true }])
      const [, ...results] = await Promise.all([call('admin', 'DELETE', `/custom-fields/${field.id}`), ...Array.from({ length: 6 }, () => open(list))])
      for (const { personIds, problems } of results) {
        expect(personIds.filter((id) => filled.includes(id))).toEqual([])
        if (problems.length) expect(personIds).toEqual([])
      }
    }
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
