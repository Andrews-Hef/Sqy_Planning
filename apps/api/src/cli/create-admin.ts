/**
 * Crée (ou promeut) un compte administrateur.
 *
 *   node dist/cli/create-admin.js <email> <prénom> <nom> [--genre F|M]
 *
 * Compte existant : le mot de passe est remplacé, les sessions ouvertes sont coupées, la fiche ne change pas.
 * Mot de passe : variable ADMIN_PASSWORD, sinon un mot de passe aléatoire est généré et affiché.
 */
import 'dotenv/config'
import { PrismaPg } from '@prisma/adapter-pg'
import { randomBytes } from 'node:crypto'
import { DEFAULT_SERVICE_TYPES, DEFAULT_TEAMS, insertServiceTypes, insertTeams } from '../common/defaults'
import { PrismaClient } from '../generated/prisma/client'
import { parseAdminArgs, saveAdmin, USAGE } from './admin'

async function main() {
  const input = parseAdminArgs(process.argv.slice(2))
  if (!input) {
    console.error(USAGE)
    process.exit(1)
  }
  const password = process.env.ADMIN_PASSWORD || randomBytes(12).toString('base64url')
  if (password.length < 8) throw new Error('ADMIN_PASSWORD doit faire au moins 8 caractères')

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) })
  try {
    const result = await saveAdmin(prisma, input, password)
    console.log(result === 'created' ? `Administrateur créé : ${input.email}` : `Compte existant promu administrateur, sessions coupées : ${input.email}`)
    // Fresh installation: default teams and service types, so plans can be created.
    // Types first: teams are linked to them.
    if ((await prisma.serviceType.count()) === 0) {
      await insertServiceTypes(prisma, DEFAULT_SERVICE_TYPES)
      console.log('Types de célébration par défaut créés')
    }
    if ((await prisma.team.count()) === 0) {
      await insertTeams(prisma, DEFAULT_TEAMS)
      console.log('Équipes par défaut créées')
    }
    console.log('Le nom de l’église se règle dans Rassemble, menu Réglages.')
    if (!process.env.ADMIN_PASSWORD) console.log(`Mot de passe généré : ${password}`)
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
