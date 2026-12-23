import { parseArgs } from 'node:util'
import * as argon2 from 'argon2'
import { passwordColumns } from '../auth/tokens'
import type { Gender, PrismaClient } from '../generated/prisma/client'

export const USAGE = 'Usage : create-admin <email> <prénom> <nom> [--genre F|M]'

export interface AdminInput {
  email: string
  firstName: string
  lastName: string
  gender: Gender
}

/** Reads the command line; null when it is incomplete or invalid. The gender defaults to M, as before the option existed. */
export function parseAdminArgs(args: string[]): AdminInput | null {
  let parsed
  try {
    parsed = parseArgs({ args, options: { genre: { type: 'string', default: 'M' } }, allowPositionals: true })
  } catch {
    return null
  }
  const [email, firstName, lastName] = parsed.positionals
  const gender = parsed.values.genre.toUpperCase()
  if (!email || !firstName || !lastName || (gender !== 'F' && gender !== 'M')) return null
  return { email: email.trim().toLowerCase(), firstName, lastName, gender }
}

/**
 * Creates the administrator, or promotes the existing account and replaces its password.
 * In that case its sessions are signed out, a pending link is cancelled, its delegated roles are cleared, and the person's fiche (name, gender) is left as is.
 */
export async function saveAdmin(prisma: Pick<PrismaClient, 'user' | 'person'>, input: AdminInput, password: string): Promise<'created' | 'promoted'> {
  const { email, firstName, lastName, gender } = input
  const existing = await prisma.user.findUnique({ where: { email } })
  if (existing) {
    await prisma.user.update({ where: { id: existing.id }, data: { role: 'admin', accessRoles: { set: [] }, ...(await passwordColumns(password)) } })
    return 'promoted'
  }
  const person = await prisma.person.create({
    data: { firstName, lastName, gender, email, status: 'membre', tags: [], joinedAt: new Date() },
  })
  await prisma.user.create({ data: { email, passwordHash: await argon2.hash(password), role: 'admin', personId: person.id } })
  return 'created'
}
