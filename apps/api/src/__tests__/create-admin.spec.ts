import * as argon2 from 'argon2'
import { describe, expect, it, vi } from 'vitest'
import { parseAdminArgs, saveAdmin } from '../cli/admin'
import type { PrismaClient } from '../generated/prisma/client'

const input = { email: 'lea.blanc@exemple.fr', firstName: 'Léa', lastName: 'Blanc', gender: 'F' as const }

function fakePrisma(existing: { id: string } | null) {
  const user = { findUnique: vi.fn(async () => existing), update: vi.fn(async (_: unknown) => ({})), create: vi.fn(async (_: unknown) => ({})) }
  const person = { create: vi.fn(async (_: unknown) => ({ id: 'p1' })) }
  return { user, person, client: { user, person } as unknown as PrismaClient }
}

describe('parseAdminArgs', () => {
  it('accepte la commande du README, genre M par défaut', () => {
    expect(parseAdminArgs(['Prenom.Nom@mail.fr', 'Prénom', 'Nom'])).toEqual({ email: 'prenom.nom@mail.fr', firstName: 'Prénom', lastName: 'Nom', gender: 'M' })
  })

  it('accepte --genre à n’importe quelle place', () => {
    expect(parseAdminArgs(['lea.blanc@exemple.fr', 'Léa', 'Blanc', '--genre', 'F'])).toEqual(input)
    expect(parseAdminArgs(['--genre=f', 'lea.blanc@exemple.fr', 'Léa', 'Blanc'])).toEqual(input)
  })

  it('refuse une commande incomplète, un genre ou une option inconnus', () => {
    expect(parseAdminArgs(['lea.blanc@exemple.fr', 'Léa'])).toBeNull()
    expect(parseAdminArgs(['lea.blanc@exemple.fr', 'Léa', 'Blanc', '--genre', 'X'])).toBeNull()
    expect(parseAdminArgs(['lea.blanc@exemple.fr', 'Léa', 'Blanc', '--genre'])).toBeNull()
    expect(parseAdminArgs(['lea.blanc@exemple.fr', 'Léa', 'Blanc', '--role', 'x'])).toBeNull()
  })
})

describe('saveAdmin', () => {
  it('sur un compte existant, change le mot de passe, coupe les anciennes sessions et annule un lien en attente', async () => {
    const db = fakePrisma({ id: 'u1' })
    expect(await saveAdmin(db.client, input, 'mot-de-passe-test')).toBe('promoted')
    const { where, data } = db.user.update.mock.calls[0][0] as { where: object; data: { passwordHash: string } }
    expect(where).toEqual({ id: 'u1' })
    expect(data).toMatchObject({ role: 'admin', tokenVersion: { increment: 1 }, inviteTokenHash: null, inviteExpiresAt: null, accessRoles: { set: [] } })
    expect(await argon2.verify(data.passwordHash, 'mot-de-passe-test')).toBe(true)
    expect(db.person.create).not.toHaveBeenCalled()
  })

  it('crée la fiche avec le genre demandé', async () => {
    const db = fakePrisma(null)
    expect(await saveAdmin(db.client, input, 'mot-de-passe-test')).toBe('created')
    expect(db.person.create.mock.calls[0][0]).toMatchObject({ data: { firstName: 'Léa', gender: 'F' } })
    expect(db.user.create.mock.calls[0][0]).toMatchObject({ data: { role: 'admin', personId: 'p1' } })
  })
})
