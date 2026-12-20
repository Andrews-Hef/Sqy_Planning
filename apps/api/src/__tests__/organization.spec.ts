import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { describe, expect, it } from 'vitest'
import { UpdateOrganizationDto } from '../organization/organization.controller'

const errors = async (body: object) => {
  const dto = plainToInstance(UpdateOrganizationDto, body)
  return { dto, errors: (await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property) }
}

describe('UpdateOrganizationDto', () => {
  it('refuse un nom vide, même fait d’espaces', async () => {
    expect((await errors({ name: '   ' })).errors).toEqual(['name'])
  })

  it('accepte un e-mail vide (champ effacé) mais pas un e-mail invalide', async () => {
    expect((await errors({ email: '' })).errors).toEqual([])
    expect((await errors({ email: 'pas-un-email' })).errors).toEqual(['email'])
  })

  it('retire les espaces autour des valeurs', async () => {
    const { dto, errors: e } = await errors({ name: '  Église Saint-Jean ', city: ' Lyon ' })
    expect(e).toEqual([])
    expect(dto).toMatchObject({ name: 'Église Saint-Jean', city: 'Lyon' })
  })

  it('refuse les champs inconnus', async () => {
    expect((await errors({ id: 2 })).errors).toEqual(['id'])
  })
})
