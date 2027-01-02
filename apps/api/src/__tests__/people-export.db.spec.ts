/**
 * Un export réimporté tel quel redonne les mêmes fiches, contre une vraie base et par les routes.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run people-export.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { CustomField, ImportPreview, ImportRequest, PersonList } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Prisma } from '../generated/prisma/client'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const day = (d: string) => new Date(d)

type Fiche = Partial<Prisma.PersonCreateManyInput>

/** Accepted by the form, and by the import too. */
const PLAIN: Record<string, Fiche> = {
  complete: { email: 'Anne.Leroy@Exemple.fr', phone: '+33 6 00 00 00 00', address: '3 rue des Lilas; bât. "B"', city: 'Lyon', birthdate: day('1984-02-29'), status: 'participant', gender: 'M' },
  formules: { firstName: '=1+1', phone: '-12', address: '@cmd', city: "'=déjà", notes: "''-2" },
  notes: { notes: 'Ligne 1\nLigne 2;\r\n\r\n"citation", fin\tet suite' },
  etiquettes: { tags: ['Son, lumière', 'dit "Zo"', '"cité" ; | fin', '=1', "'", 'Été'] },
}
/** Accepted by the form, or already there: a new file with such a value deserves a look first. */
const DOUBTFUL: Record<string, Fiche> = {
  arrivee: { joinedAt: day('2099-09-01') },
  naissance: { birthdate: day('2099-01-01') },
  annee: { birthdate: day('0084-03-05'), joinedAt: day('1850-01-01') },
  email: { email: 'anne@exemple' },
  tags: { tags: Array.from({ length: 21 }, (_, i) => `Étiquette ${i}`) },
  longue: { tags: ['x'.repeat(80)] },
}

describe.skipIf(!url)('export puis import, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let list: string
  let fields: CustomField[]
  const send = <T>(method: string, path: string, body?: unknown) => api.call<T>('admin', method, path, body)
  const mine = { lastName: RUN, tags: { has: RUN } }

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    list = (await send<PersonList>('POST', '/person-lists', { name: RUN, criteria: { tags: { values: [RUN], match: 'all' } } })).data.id
    const field = async (name: string, type: string, options: string[] = []) => (await send<CustomField>('POST', '/custom-fields', { name: `${RUN} ${name}`, type, options: options.map((o) => ({ name: o })) })).data
    fields = [await field('texte', 'text'), await field('+ date', 'date'), await field('ouinon', 'boolean'), await field('choix; "x"', 'choice', ['A+', 'A-', '=Été']), await field('langues', 'choices', ['Français', 'Anglais, oral', '"Créole"', '=Été'])]
  })
  afterAll(async () => {
    await api.prisma.personList.deleteMany({ where: { name: RUN } })
    await api.prisma.customField.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.stop()
  })

  /** Everything the file holds about the fiches, without their ids. */
  const snapshot = async () => {
    const people = await api.prisma.person.findMany({ where: mine, include: { customValues: { orderBy: { fieldId: 'asc' }, include: { choices: { select: { optionId: true }, orderBy: { optionId: 'asc' } } } }, household: { select: { role: true, household: { select: { name: true } } } } } })
    return people.map(({ id: _id, customValues, ...p }) => ({ ...p, values: customValues.map(({ personId: _p, ...v }) => v) })).sort((a, b) => (a.firstName < b.firstName ? -1 : 1))
  }

  /** Creates the fiches, exports them, deletes them, and hands over the file. */
  async function exported(fiches: Record<string, Fiche>) {
    await api.prisma.person.deleteMany({ where: mine })
    const [text, date, flag, choice, several] = fields
    for (const [i, [firstName, fiche]] of Object.entries(fiches).entries()) {
      const { id } = await api.prisma.person.create({ data: { firstName, lastName: RUN, gender: 'F', status: 'membre', joinedAt: day('2020-01-02'), ...fiche, tags: [...((fiche.tags as string[]) ?? []), RUN] } })
      const value = (fieldId: string, v: object) => ({ personId: id, fieldId, ...v })
      await api.prisma.customValue.createMany({ data: [value(text.id, { text: ['=1+1', "'=1", 'dit "oui"; non', '-'][i % 4] }), value(date.id, { date: day('2031-12-01') }), value(flag.id, { flag: i % 2 === 0 }), value(choice.id, { optionId: choice.options[i % 3].id })] })
      await api.prisma.customValue.create({ data: { ...value(several.id, {}), choices: { create: several.options.slice(i % 4).map((o) => ({ optionId: o.id })) } } })
    }
    const before = await snapshot()
    const file = Buffer.from((await send(`GET`, `/people/export?list=${list}`)).text).toString('base64')
    await api.prisma.person.deleteMany({ where: mine })
    return { before, file }
  }
  const preview = async (body: ImportRequest) => (await send<ImportPreview>('POST', '/people/import/preview', body)).data

  it('les mêmes fiches reviennent, à l’identique', async () => {
    const { before, file } = await exported(PLAIN)
    const { mapping, counts, rows } = await preview({ file })
    expect(counts, JSON.stringify(rows)).toEqual({ ready: 4, error: 0, duplicate: 0, doubtful: 0, cutPhones: 0 })
    expect((await send('POST', '/people/import', { file, mapping })).status).toBe(201)
    expect(await snapshot()).toEqual(before)
  })

  it('une valeur douteuse est refusée, puis gardée telle quelle si l’admin le demande', async () => {
    const { before, file } = await exported(DOUBTFUL)
    const refused = await preview({ file })
    expect(refused.counts).toEqual({ ready: 0, error: 6, duplicate: 0, doubtful: 6, cutPhones: 0 })
    expect((await send('POST', '/people/import', { file, mapping: refused.mapping })).status).toBe(400)
    expect(await snapshot()).toEqual([])

    const { mapping, counts } = await preview({ file, keepDoubtful: true })
    expect(counts).toEqual({ ready: 6, error: 0, duplicate: 0, doubtful: 6, cutPhones: 0 })
    expect((await send('POST', '/people/import', { file, mapping, keepDoubtful: true })).status).toBe(201)
    expect(await snapshot()).toEqual(before)
  })

  it('un téléphone à 9 chiffres revient tel quel ; il n’est complété que si l’admin le demande', async () => {
    const { before, file } = await exported({ Anne: { phone: '612345678' } })
    const { mapping, counts, rows, notices } = await preview({ file })
    expect(counts).toEqual({ ready: 1, error: 0, duplicate: 0, doubtful: 0, cutPhones: 1 })
    expect(rows[0].warnings).toEqual(['Téléphone : 612345678 semble incomplet (0612345678 ?).'])
    expect(notices).toEqual([])
    expect((await send('POST', '/people/import', { file, mapping })).status).toBe(201)
    expect(await snapshot()).toEqual(before)

    await api.prisma.person.deleteMany({ where: mine })
    expect((await send('POST', '/people/import', { file, mapping, completePhones: true })).status).toBe(201)
    expect(await snapshot()).toEqual([{ ...before[0], phone: '0612345678' }])
  })

  it('même e-mail pour un couple, homonymes : doublons probables, créés si on les coche', async () => {
    const { before, file } = await exported({ Anne: { email: 'couple@exemple.fr' }, Marc: { email: 'couple@exemple.fr' } })
    const { mapping, counts, rows } = await preview({ file })
    expect(counts).toMatchObject({ ready: 1, duplicate: 1 })
    const includeDuplicates = rows.filter((r) => r.status === 'duplicate').map((r) => r.line)
    expect((await send('POST', '/people/import', { file, mapping, includeDuplicates })).status).toBe(201)
    expect(await snapshot()).toEqual(before)
  })

  it('foyers : ils reviennent avec leurs rôles ; deux foyers du même nom restent séparés', async () => {
    const { prisma } = api
    await prisma.person.deleteMany({ where: mine })
    const person = (firstName: string) => prisma.person.create({ data: { firstName, lastName: RUN, status: 'membre', tags: [RUN], joinedAt: day('2020-01-02') } })
    const [anne, zoe, marc] = [await person('Anne'), await person('Zoé'), await person('Marc')]
    const name = `${RUN} famille`
    try {
      await prisma.household.create({ data: { name, members: { create: [{ personId: anne.id, role: 'adulte' }, { personId: zoe.id, role: 'enfant' }] } } })
      await prisma.household.create({ data: { name, createdAt: new Date(Date.now() + 1000), members: { create: [{ personId: marc.id, role: 'adulte' }] } } })
      const file = Buffer.from((await send('GET', `/people/export?list=${list}`)).text).toString('base64')
      await prisma.household.deleteMany({ where: { name } })
      await prisma.person.deleteMany({ where: mine })
      const { mapping, households } = await preview({ file })
      expect(households).toMatchObject([{ name, existing: [] }, { name: `${name} (2)`, existing: [] }])
      expect((await send('POST', '/people/import', { file, mapping })).status).toBe(201)
      expect((await snapshot()).map((p) => [p.firstName, p.household?.role, p.household?.household.name])).toEqual([['Anne', 'adulte', name], ['Marc', 'adulte', `${name} (2)`], ['Zoé', 'enfant', name]])
    } finally {
      await prisma.household.deleteMany({ where: { name: { startsWith: RUN } } })
    }
  })
})
