/**
 * Imports de fiches et de chants dans une base déjà remplie, contre une vraie base et par les routes.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run imports.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { CustomField, EventImportPreview, ImportPreview, ImportResult } from '@rassemble/shared'
import { Client } from 'pg'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { YEAR } from './future'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const KEEP = Object.fromEntries(['firstName', 'lastName', 'gender', 'email', 'phone', 'address', 'city', 'birthdate', 'status', 'joinedAt', 'tags', 'notes'].map((f) => [f, 'kept']))

describe.skipIf(!url)('imports en volume, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let field: CustomField
  const send = <T = { message: string }>(method: string, path: string, body?: unknown) => api.call<T>('admin', method, path, body)
  const imported = { lastName: RUN, firstName: { startsWith: 'Importée' } }

  /** `count` fiches from number `from`, with the accents, line breaks and formulas of a real file. */
  const csv = (from: number, count: number) => {
    const rows = Array.from({ length: count }, (_, i) => `Importée ${from + i};${RUN};Mme;i${from + i}.${RUN}@exemple.fr;"${i} rue du Bœuf;\nbât. ""B""";05/03/1984;=1+${i}`)
    return Buffer.from(`\uFEFF\r\nPrénom;Nom;Genre;E-mail;Adresse;Date de naissance;${field.name}\r\n${rows.join('\r\n;;;;;;\r\n')}\r\n`).toString('base64')
  }
  const mappingOf = async (file: string) => (await send<ImportPreview>('POST', '/people/import/preview', { file })).data.mapping
  const importFile = async (file: string) => send<ImportResult & { message: string }>('POST', '/people/import', { file, mapping: await mappingOf(file) })

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    field = (await send<CustomField>('POST', '/custom-fields', { name: `${RUN} métier`, type: 'text', options: [] })).data
    await api.prisma.person.createMany({ data: Array.from({ length: 600 }, (_, i) => ({ firstName: `Déjà là ${i}`, lastName: RUN, gender: 'F' as const, status: 'membre' as const, tags: [], joinedAt: new Date('2020-01-01') })) })
  })
  afterEach(async () => {
    await api.prisma.person.deleteMany({ where: imported })
    await api.prisma.song.deleteMany({ where: { title: { startsWith: RUN } } })
  })
  afterAll(async () => {
    await api.prisma.customField.deleteMany({ where: { id: field.id } })
    await api.stop()
  })

  it('1 000 fiches, envoyées par deux personnes au même instant : créées une seule fois', async () => {
    const file = csv(0, 1000)
    const answers = await Promise.all([importFile(file), importFile(file)])
    expect(answers.map((a) => a.status).sort()).toEqual([201, 400])
    expect(answers.find((a) => a.status === 201)!.data).toEqual({ created: 1000, skippedDuplicates: 0 })
    expect(answers.find((a) => a.status === 400)!.data.message).toContain('toutes les lignes sont des doublons probables')
    expect(await api.prisma.person.count({ where: imported })).toBe(1000)
    const one = await api.prisma.person.findFirstOrThrow({ where: { ...imported, firstName: 'Importée 7' }, include: { customValues: true } })
    expect(one).toMatchObject({ address: '7 rue du Bœuf;\nbât. "B"', birthdate: new Date('1984-03-05'), customValues: [{ text: '=1+7' }] })
  })

  it('tableau copié d’un tableur (tabulations, UTF-16 sans BOM, ligne « sep= ») : l’aperçu n’écrit rien, le même envoi répété ne crée qu’une fois', async () => {
    const text = `sep=\t\r\nPrénom(s)\tNom de famille\tCivilité\tTél.\tMail\tNé(e) le\tCode postal\r\nImportée Zoé\t${RUN}\tMme\t612345678\tzoe.${RUN}@exemple.fr\t05/03/1984\t69003\r\n`
    const file = Buffer.from(text, 'utf16le').toString('base64')
    const { data: preview } = await send<ImportPreview>('POST', '/people/import/preview', { file })
    expect(preview).toMatchObject({ encoding: 'utf-16', delimiter: '\t', mapping: { firstName: 0, lastName: 1, gender: 2, phone: 3, email: 4, birthdate: 5 }, counts: { ready: 1, error: 0, cutPhones: 1 } })
    expect(preview.notices).toEqual([expect.stringContaining('Non importé : « Code postal ».')])
    expect(preview.rows[0].line).toBe(3)
    expect(await api.prisma.person.count({ where: imported })).toBe(0)

    const request = { id: randomUUID(), file, mapping: preview.mapping, completePhones: true }
    for (let i = 0; i < 2; i++) expect(await send('POST', '/people/import', request)).toMatchObject({ status: 201, data: { created: 1 } })
    expect(await api.prisma.person.findMany({ where: imported })).toMatchObject([{ firstName: 'Importée Zoé', gender: 'F', phone: '0612345678', birthdate: new Date('1984-03-05') }])
  })

  it('foyers du même nom : l’aperçu les montre, et rien ne passe sans un choix', async () => {
    const { prisma } = api
    const name = `${RUN} Famille Été`
    const file = Buffer.from(`Prénom;Nom;Foyer;Rôle dans le foyer\nImportée Anne;${RUN};${name};\nImportée Zoé;${RUN};${name.toUpperCase()};enfant\nImportée Seule;${RUN};;\n`).toString('base64')
    const mapping = await mappingOf(file)
    const households = () => prisma.household.findMany({ where: { name: { startsWith: RUN, mode: 'insensitive' } }, include: { members: { include: { person: true } } }, orderBy: { createdAt: 'asc' } })
    try {
      // None yet: created without a question.
      expect((await send('POST', '/people/import', { file, mapping })).status).toBe(201)
      const [first] = await households()
      expect(first).toMatchObject({ name })
      expect(first.members.map((m) => [m.person.firstName, m.role]).sort()).toEqual([['Importée Anne', 'adulte'], ['Importée Zoé', 'enfant']])
      await prisma.person.updateMany({ where: imported, data: { firstName: 'Déjà là' } })

      const [found] = (await send<ImportPreview>('POST', '/people/import/preview', { file })).data.households
      expect(found).toMatchObject({ name, lines: [2, 3], existing: [{ id: first.id, name, members: [`Déjà là ${RUN}`, `Déjà là ${RUN}`] }] })
      expect(await send('POST', '/people/import', { file, mapping })).toMatchObject({ status: 409, data: { message: expect.stringContaining('existe déjà') } })
      expect(await send('POST', '/people/import', { file, mapping, households: { [found.key]: randomUUID() } })).toMatchObject({ status: 409, data: { message: expect.stringContaining('renommé ou supprimé') } })
      expect((await send('POST', '/people/import', { file, mapping, households: { [found.key]: 3 } })).status).toBe(400)
      expect(await prisma.person.count({ where: imported })).toBe(0)

      const request = { id: randomUUID(), file, mapping, households: { [found.key]: first.id } }
      for (let i = 0; i < 2; i++) expect(await send('POST', '/people/import', request)).toMatchObject({ status: 201, data: { created: 3 } })
      expect((await households()).map((h) => h.members.length)).toEqual([4])

      await prisma.person.deleteMany({ where: imported })
      expect((await send('POST', '/people/import', { file, mapping, households: { [found.key]: null } })).status).toBe(201)
      expect((await households()).map((h) => h.members.length)).toEqual([2, 2])
    } finally {
      await prisma.household.deleteMany({ where: { name: { startsWith: RUN, mode: 'insensitive' } } })
      await prisma.person.deleteMany({ where: { lastName: RUN, firstName: 'Déjà là' } })
    }
  })

  it('1 001 lignes : refusées à l’aperçu et à l’envoi, en disant comment découper', async () => {
    const file = csv(0, 1001)
    for (const path of ['/people/import/preview', '/people/import']) expect(await send('POST', path, { file, mapping: { firstName: 0, lastName: 1 } })).toMatchObject({ status: 400, data: { message: expect.stringContaining('Découpez-le en 2 fichiers') } })
    expect(await api.prisma.person.count({ where: imported })).toBe(0)
  })

  it('connexion à la base coupée au milieu : aucune fiche ne reste, et le même envoi passe ensuite', async () => {
    const file = csv(0, 50)
    const request = { id: randomUUID(), file, mapping: await mappingOf(file) }
    const db = new Client({ connectionString: url })
    await db.connect()
    try {
      // The fiches are written, their custom values wait.
      await db.query('BEGIN; LOCK TABLE "custom_values" IN SHARE MODE')
      const answer = send('POST', '/people/import', request)
      // Only the session of this test: same table, in this database.
      const cut = async () =>
        (await db.query(`SELECT pg_terminate_backend(pid) FROM pg_locks WHERE NOT granted AND relation = '"custom_values"'::regclass AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`)).rowCount
      await expect.poll(cut).toBe(1)
      expect(await answer).toMatchObject({ status: 500, data: { message: 'L’import a échoué : aucune fiche n’a été créée.' } })
      await db.query('COMMIT')
    } finally {
      await db.end()
    }
    expect(await api.prisma.person.count({ where: imported })).toBe(0)
    expect(await send('POST', '/people/import', request)).toMatchObject({ status: 201, data: { created: 50 } })
  })

  it('fusions simultanées pendant deux imports : aucun interblocage, aucun don perdu', async () => {
    await importFile(csv(0, 8))
    const people = (await api.prisma.person.findMany({ where: imported, orderBy: { firstName: 'asc' } })).map((p) => p.id)
    await api.prisma.donation.createMany({ data: people.map((personId) => ({ personId, amount: 10, fund: 'offrandes' as const, method: 'especes' as const, date: new Date('2026-01-01') })) })
    try {
      const merge = (kept: number, absorbed: number) => send('POST', `/people/${people[kept]}/merge`, { absorbedId: people[absorbed], choices: KEEP, customChoices: [{ fieldId: field.id, source: 'kept' }] })
      const [first, second, ...merges] = await Promise.all([importFile(csv(100, 300)), importFile(csv(500, 300)), merge(0, 1), merge(0, 2), merge(3, 0), merge(4, 5), merge(5, 4), merge(6, 7)])
      for (const r of [first, second]) expect(r.data).toEqual({ created: 300, skippedDuplicates: 0 })
      // 404: this fiche has just been merged into another one.
      for (const r of merges) expect([200, 404], r.text).toContain(r.status)
      const done = merges.filter((r) => r.status === 200).length
      expect(await api.prisma.person.count({ where: imported })).toBe(600 + 8 - done)
      expect(await api.prisma.donation.count({ where: { person: imported } })).toBe(8)
    } finally {
      await api.prisma.donation.deleteMany({ where: { person: imported } })
    }
  })

  it('100 chants parmi 500, envoyés par deux personnes au même instant : créés une seule fois', async () => {
    await api.prisma.song.createMany({ data: Array.from({ length: 500 }, (_, i) => ({ title: `${RUN} déjà là ${i}`, author: '', ccli: '', sections: [] })) })
    const songs = Array.from({ length: 100 }, (_, i) => ({ title: `${RUN} Été ${i}`, sections: [{ type: 'refrain', text: 'Paroles inventées\n'.repeat(500) }] }))
    const answers = await Promise.all([1, 2].map(() => send('POST', '/songs/import', { songs })))
    expect(answers.map((a) => a.status).sort()).toEqual([201, 409])
    expect(await api.prisma.song.count({ where: { title: { startsWith: `${RUN} Été` }, arrangements: { some: {} } } })).toBe(100)
  })

  it('événements : l’aperçu n’écrit rien, une erreur bloque tout, et deux envois au même instant ne créent qu’une fois', async () => {
    const mine = { title: { startsWith: RUN } }
    const fileOf = (...rows: string[]) => Buffer.from(['Titre;Date;Heure de début;Heure de fin', ...rows].join('\r\n')).toString('base64')
    const days = Array.from({ length: 10 }, (_, i) => `${RUN} Prière;${String(i + 1).padStart(2, '0')}/03/${YEAR};19:00;20:30`)
    try {
      const file = fileOf(...days)
      const { data: preview } = await send<EventImportPreview>('POST', '/events/import/preview', { file })
      expect(preview.rows.map((r) => r.status)).toEqual(days.map(() => 'ready'))
      expect(await send('POST', '/events/import', { file: fileOf(...days, `${RUN};31/02/${YEAR};19:00;`) })).toMatchObject({ status: 400, data: { message: '1 ligne en erreur (ligne 12) : aucun événement n’a été créé.' } })
      expect(await send('POST', '/events/import', { file: fileOf() })).toMatchObject({ status: 400, data: { message: 'Le fichier ne contient que la ligne de titres.' } })
      expect(await send('POST', '/events/import', { file: Buffer.from('Nom;Lieu\nA;B').toString('base64') })).toMatchObject({ status: 400, data: { message: expect.stringContaining('Colonnes introuvables') } })
      expect(await api.prisma.calendarEvent.count({ where: mine })).toBe(0)

      const answers = await Promise.all([1, 2].map(() => send('POST', '/events/import', { file })))
      expect(answers.map((a) => a.status).sort()).toEqual([201, 400])
      expect(answers.find((a) => a.status === 201)!.data).toEqual({ created: 10, skippedDuplicates: 0 })
      expect(await api.prisma.calendarEvent.findFirst({ where: mine, orderBy: { start: 'asc' } })).toMatchObject({ start: new Date(`${YEAR}-03-01T18:00:00Z`), durationMin: 90, category: 'communaute', checkInEnabled: true, registrationEnabled: false })

      expect(await send('POST', '/events/import', { file: fileOf(...days, `${RUN} Repas;11/03/${YEAR};12:00;14:00`), includeDuplicates: [2] })).toMatchObject({ status: 201, data: { created: 2, skippedDuplicates: 9 } })
      expect(await api.prisma.calendarEvent.count({ where: mine })).toBe(12)
    } finally {
      await api.prisma.calendarEvent.deleteMany({ where: mine })
    }
  })

  it('trop d’éléments pour un import : refusé avant la validation, dont la durée s’envole ; le plus gros import permis passe', async () => {
    const section = { type: 'couplet', text: 'x' }
    const songs = (count: number, sections: number) => ({ songs: Array.from({ length: count }, (_, i) => ({ title: `${RUN} ${i}`, sections: Array.from({ length: sections }, () => section) })) })
    const keys = Object.fromEntries(Array.from({ length: 1001 }, (_, i) => [`k${i}`, 0]))
    const file = csv(0, 1)
    for (const [path, body] of [
      ['/songs/import', { songs: [keys] }], ['/songs/import', songs(1001, 0)], ['/songs/import', songs(100, 200)],
      ['/people/import', { file, mapping: keys }], ['/people/import/preview', { file, mapping: keys }],
    ] as const) expect(await send('POST', path, body), path).toMatchObject({ status: 413, data: { message: 'Envoi trop volumineux.' } })
    expect((await send('POST', '/songs/import', songs(101, 1))).data.message).toEqual(['100 chants au maximum par import.'])
    expect((await send('POST', '/songs/import', songs(100, 60))).status).toBe(201)
  })
})
