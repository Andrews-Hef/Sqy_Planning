/**
 * Tout ce qui demande une vraie base, dans l'ordre, en local comme dans la CI (npm run test:base, à la racine).
 * TEST_DATABASE_URL : une base réservée aux tests. S'arrête à la première erreur.
 */
import { spawnSync } from 'node:child_process'
import { testDatabaseUrl } from './test-database.mjs'

let url
try {
  url = testDatabaseUrl()
} catch (err) {
  console.error(err.message)
  process.exit(1)
}

const STEPS = [
  ['Client Prisma', 'prisma generate'],
  ['Migrations', 'prisma migrate deploy'],
  ['Aucun écart entre les migrations et le schéma', 'prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code'],
  ['Construction de l’API', 'nest build'],
  ['Tests sur la base, mise à jour de données anciennes et parcours', 'vitest run --config vitest.base.config.mts'],
]

for (const [title, command] of STEPS) {
  console.log(`\n── ${title}`)
  const [name, ...args] = command.split(' ')
  // npm puts node_modules/.bin in the path; Windows needs a shell to find its .cmd files.
  const { status, error } = spawnSync(name, args, { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, DATABASE_URL: url } })
  if (error) console.error(error.message)
  if (status !== 0) {
    console.error(`\nÉchec : ${title}`)
    process.exit(1)
  }
}
