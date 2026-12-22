import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { describe, expect, it } from 'vitest'
import { OrganizationController, UpdateOrganizationDto, type OrganizationService } from '../organization/organization.controller'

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

  it('accepte un lien de don https:// ou vide (dons en ligne désactivés)', async () => {
    expect((await errors({ donationUrl: 'https://pay.sumup.com/b2c/QEXEMPLE' })).errors).toEqual([])
    expect((await errors({ donationUrl: '' })).errors).toEqual([])
    expect((await errors({ donationUrl: '   ' })).dto.donationUrl).toBe('')
  })

  it('refuse un lien de don javascript:, http:// ou qui n’est pas une adresse', async () => {
    for (const donationUrl of ['javascript:alert(1)', 'http://pay.sumup.com/b2c/QEXEMPLE', 'data:text/html,x', 'pay.sumup.com/b2c/QEXEMPLE', 'https://', 'ftp://exemple.fr', 'https://pay.sumup.com@exemple.fr']) {
      const { errors: e } = await errors({ donationUrl })
      expect(e, donationUrl).toEqual(['donationUrl'])
    }
  })
})

describe('GET /organization (sans connexion)', () => {
  it('ne renvoie que le nom et la ville, jamais le lien de don', async () => {
    const service = {
      get: async () => ({ name: 'Église test', city: 'Lyon', email: 'a@exemple.fr', phone: '', website: '', address: '', donationUrl: 'https://pay.sumup.com/b2c/QEXEMPLE' }),
    } as unknown as OrganizationService
    const body = await new OrganizationController(service).get()
    expect(body).toEqual({ name: 'Église test', city: 'Lyon' })
    expect(JSON.stringify(body)).not.toContain('sumup')
  })
})
