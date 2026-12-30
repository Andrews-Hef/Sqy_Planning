/** Chaque fichier de test rend la base comme il l'a trouvée, table par table (vitest.base.config.mts). */
import { Client } from 'pg'
import { afterAll, beforeAll, expect } from 'vitest'

/** Table → number of rows and hash of their content. */
async function contents() {
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL })
  await db.connect()
  try {
    const { rows: tables } = await db.query<{ name: string }>(`SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`)
    const all: Record<string, string> = {}
    for (const { name } of tables) {
      // The API forgets older ones by itself (common/once.ts).
      const kept = name === 'creations' ? `WHERE "createdAt" > now() - interval '2 days'` : ''
      const { rows } = await db.query<{ is: string }>(`SELECT count(*) || ' ' || md5(coalesce(string_agg(t::text, E'\\n' ORDER BY t::text), '')) AS is FROM "${name}" t ${kept}`)
      all[name] = rows[0].is
    }
    return all
  } finally {
    await db.end()
  }
}

let before: Record<string, string>

beforeAll(async () => {
  before = await contents()
})
afterAll(async () => {
  expect(await contents(), 'ce fichier a laissé des données dans la base').toEqual(before)
})
