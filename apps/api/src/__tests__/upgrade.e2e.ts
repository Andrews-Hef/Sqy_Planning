/**
 * Mise à jour d'une église déjà installée : les migrations passent sur des données d'avant, sans rien perdre,
 * et l'API d'aujourd'hui les lit. Lancé par npm run test:base.
 *
 * Chaque fichier de old-data/ porte le nom d'une migration : ses lignes sont écrites une fois celle-ci appliquée.
 * Une migration qui transforme des données mérite le sien.
 */
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { AuthResponse, BootstrapData } from '@rassemble/shared'
import * as argon2 from 'argon2'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DEFAULT_CHOICES } from '../common/defaults'
import { ownDatabase, query, run, startBuiltApi } from './built-api'

const MIGRATIONS = resolve('prisma/migrations')
const OLD_DATA = resolve('src/__tests__/old-data')
const PASSWORD = 'mot-de-passe-d-essai'

describe('mise à jour d’une base remplie', () => {
  let database: Awaited<ReturnType<typeof ownDatabase>>
  /** Table → number of rows before the update. */
  let before: Record<string, number>
  /** The tables that must all have rows: those of the files but the last, which only fills what the migration after it transforms. */
  let filled: string[]
  const read = <T extends object>(sql: string) => query<T>(database.url, sql)

  async function counts() {
    const tables = await read<{ name: string }>(`SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`)
    const all: Record<string, number> = {}
    for (const { name } of tables) all[name] = (await read<{ n: number }>(`SELECT count(*)::int AS n FROM "${name}"`))[0].n
    return all
  }

  /** Applies the migrations up to this one, as `prisma migrate deploy` did at the time. */
  function deployUpTo(last: string) {
    const dir = mkdtempSync(join(tmpdir(), 'rassemble-migrations-'))
    try {
      for (const name of readdirSync(MIGRATIONS)) if (name <= last || name === 'migration_lock.toml') cpSync(join(MIGRATIONS, name), join(dir, name), { recursive: true })
      const config = join(dir, 'prisma.config.mjs')
      writeFileSync(config, `export default ${JSON.stringify({ schema: resolve('prisma/schema.prisma'), migrations: { path: dir }, datasource: { url: database.url } })}`)
      run(database.url, 'prisma', ['migrate', 'deploy', '--config', config])
    } finally {
      rmSync(dir, { recursive: true })
    }
  }

  beforeAll(async () => {
    database = await ownDatabase('mise_a_jour')
    for (const file of readdirSync(OLD_DATA).sort()) {
      const migration = file.replace(/\.sql$/, '')
      expect(readdirSync(MIGRATIONS), 'old-data/ : nom de migration inconnu').toContain(migration)
      filled = Object.keys(await counts())
      deployUpTo(migration)
      await read(readFileSync(join(OLD_DATA, file), 'utf8'))
    }
    await query(database.url, `UPDATE "users" SET "passwordHash" = $1 WHERE "id" = 'u-ada'`, [await argon2.hash(PASSWORD)])
    before = await counts()
    run(database.url, 'prisma', ['migrate', 'deploy'])
  })
  afterAll(() => database?.drop())

  it('aucune ligne perdue, et le schéma est celui d’une installation neuve', async () => {
    expect(filled.filter((table) => !before[table]), 'une table d’avant sans donnée ne prouve rien').toEqual([])
    expect(await counts()).toMatchObject(before)
    // Fails when there is a difference.
    run(database.url, 'prisma', ['migrate', 'diff', '--from-config-datasource', '--to-schema', 'prisma/schema.prisma', '--exit-code'])
  })

  it('les données transformées par les migrations gardent leur contenu', async () => {
    expect(await read(`SELECT "id", "sections", "links" FROM "songs" ORDER BY "id"`)).toEqual([
      { id: 's-1', sections: [{ type: 'autre', text: 'Ligne une\n\n  Ligne "deux" \\ fin' }], links: [] },
      { id: 's-2', sections: [], links: [] },
    ])
    expect(await read(`SELECT "songId", "name", "key", "link" FROM "arrangements" ORDER BY "songId"`)).toEqual([
      { songId: 's-1', name: 'Principal', key: 'Ré', link: 'https://exemple.fr/chant' },
      { songId: 's-2', name: 'Principal', key: '', link: '' },
    ])
    // Every team used to serve on every type.
    expect(await read(`SELECT "A", "B" FROM "_ServiceTypeToTeam"`)).toHaveLength(4)
    expect(await read(`SELECT "id", jsonb_array_length("template") AS steps, "category", "defaultWeekday" FROM "service_types" ORDER BY "id"`)).toEqual([
      { id: 'st-autre', steps: 0, category: 'culte', defaultWeekday: null },
      { id: 'st-dimanche', steps: 13, category: 'culte', defaultWeekday: 0 },
      { id: 'st-priere', steps: 0, category: 'priere', defaultWeekday: null },
    ])
    expect(await read(`SELECT DISTINCT "access" FROM "groups"`)).toEqual([{ access: 'open' }])
  })

  it('statuts et catégories : les mêmes valeurs, et les listes d’une installation neuve', async () => {
    const values = async (table: string, column: string) => Object.fromEntries((await read<{ id: string; is: string }>(`SELECT "id", "${column}" AS is FROM "${table}"`)).map((r) => [r.id, r.is]))
    expect(await values('people', 'status')).toMatchObject({ 'p-ada': 'membre', 'p-participant': 'participant', 'p-inactif': 'inactif' })
    expect(await values('groups', 'category')).toMatchObject({ 'g-jeunes': 'jeunes', 'g-etude': 'etude', 'g-equipe': 'equipe', 'g-formation': 'formation' })
    expect(await values('events', 'category')).toMatchObject({ 'e-jeunes': 'jeunes', 'e-priere': 'priere', 'e-formation': 'formation', 'e-communaute': 'communaute' })
    for (const [list, table] of [['statuses', 'membership_statuses'], ['eventCategories', 'event_categories'], ['groupCategories', 'group_categories']] as const)
      expect(await read(`SELECT "id", "name", "color"::text FROM "${table}" ORDER BY "position"`)).toEqual(DEFAULT_CHOICES[list])
    expect(await read(`SELECT "criteria" FROM "person_lists" WHERE "id" = 'l-1'`)).toEqual([{ criteria: { status: 'participant' } }])
  })

  it('l’API d’aujourd’hui ouvre la session d’un ancien compte et lit ses données', async () => {
    const api = await startBuiltApi(database.url)
    try {
      const { accessToken } = await api.ok<AuthResponse>(null, 'POST', '/auth/login', { email: 'ada@exemple.fr', password: PASSWORD })
      const data = await api.ok<BootstrapData>(accessToken, 'GET', '/bootstrap')
      expect(data.organization).toMatchObject({ name: 'Église d’essai', city: 'Ville inventée' })
      expect(data.people.map((p) => p.id).sort()).toEqual(['p-ada', 'p-inactif', 'p-max', 'p-participant'])
      expect(data.plans.find((p) => p.id === 'plan-1')).toMatchObject({ items: [{ title: 'Accueil' }, { songId: 's-1' }], assignments: [{ personId: 'p-ada', status: 'confirmed' }] })
      expect(data.songs.find((s) => s.id === 's-1')).toMatchObject({ link: 'https://exemple.fr/chant', arrangements: [{ key: 'Ré' }] })
      expect(data.donations).toMatchObject([{ amount: 12.34 }])
    } finally {
      await api.stop()
    }
  })
})
