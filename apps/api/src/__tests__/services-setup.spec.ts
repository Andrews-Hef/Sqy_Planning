import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { describe, expect, it } from 'vitest'
import { toTemplate } from '../common/mappers'
import { CreateServiceTypeDto, CreateTeamDto } from '../services/setup.controller'
import { CreateUnavailabilityDto, UnavailabilitiesService } from '../services/unavailabilities.controller'

type Ctor<T> = new () => T

/** Validates a body like the global ValidationPipe; returns the transformed DTO and failing properties. */
async function check<T extends object>(cls: Ctor<T>, body: object) {
  const dto = plainToInstance(cls, body)
  const errs = await validate(dto, { whitelist: true, forbidNonWhitelisted: true })
  return { dto, errors: errs.map((e) => e.property), messages: errs.flatMap((e) => Object.values(e.constraints ?? {})) }
}

describe('toTemplate', () => {
  it('garde les éléments bien formés et ignore le reste', () => {
    const json = [
      { kind: 'header', title: 'Louange', durationMin: 0 },
      { kind: 'song', title: 'Grâce infinie', durationMin: 5, songId: 'song-1', description: '' },
      { kind: 'inconnu', title: 'X', durationMin: 1 },
      { kind: 'item' },
      'texte',
      null,
    ]
    expect(toTemplate(json)).toEqual([
      { kind: 'header', title: 'Louange', durationMin: 0 },
      { kind: 'song', title: 'Grâce infinie', durationMin: 5, songId: 'song-1' },
    ])
  })

  it('renvoie un modèle vide si le JSON n’est pas une liste', () => {
    expect(toTemplate({ kind: 'item' })).toEqual([])
    expect(toTemplate(null)).toEqual([])
  })

  it('met une durée nulle quand elle manque', () => {
    expect(toTemplate([{ kind: 'item', title: 'Annonces' }])).toEqual([{ kind: 'item', title: 'Annonces', durationMin: 0 }])
  })
})

describe('CreateServiceTypeDto', () => {
  it('accepte un type avec modèle et équipes', async () => {
    const r = await check(CreateServiceTypeDto, {
      name: '  Culte jeunesse ',
      defaultTime: '18:30',
      template: [{ kind: 'item', title: ' Message ', durationMin: 20 }],
      teamIds: ['team-tech'],
    })
    expect(r.errors).toEqual([])
    expect(r.dto.name).toBe('Culte jeunesse')
    expect(r.dto.template?.[0].title).toBe('Message')
  })

  it('prend une des catégories des événements, sans l’exiger', async () => {
    const type = { name: 'Soirée de prière', defaultTime: '19:30' }
    const r = await check(CreateServiceTypeDto, type)
    expect([r.errors, r.dto.category]).toEqual([[], undefined])
    for (const category of ['culte', 'jeunes', 'priere', 'formation', 'communaute']) expect((await check(CreateServiceTypeDto, { ...type, category })).errors).toEqual([])
    expect((await check(CreateServiceTypeDto, { ...type, category: 'concert' })).errors).toEqual(['category'])
  })

  it('refuse une heure invalide et un élément de modèle mal formé', async () => {
    expect((await check(CreateServiceTypeDto, { name: 'A', defaultTime: '25:00' })).errors).toEqual(['defaultTime'])
    for (const defaultWeekday of [-1, 7, 1.5, 'samedi']) expect((await check(CreateServiceTypeDto, { name: 'A', defaultTime: '10:00', defaultWeekday })).errors).toEqual(['defaultWeekday'])
    for (const defaultWeekday of [0, 6, null, undefined]) expect((await check(CreateServiceTypeDto, { name: 'A', defaultTime: '10:00', defaultWeekday })).errors).toEqual([])
    expect((await check(CreateServiceTypeDto, { name: 'A', defaultTime: '10:00', template: [{ kind: 'video', title: 'X', durationMin: -1 }] })).errors).toEqual(['template'])
  })
})

describe('CreateTeamDto', () => {
  const base = { name: 'Sécurité', serviceTypeIds: ['st-celebration'] }

  it('nettoie les postes et refuse les doublons', async () => {
    const r = await check(CreateTeamDto, { ...base, positions: [' Parking', 'Entrée '] })
    expect(r.errors).toEqual([])
    expect(r.dto.positions).toEqual(['Parking', 'Entrée'])

    const dup = await check(CreateTeamDto, { ...base, positions: ['Parking', ' Parking '] })
    expect(dup.messages).toContain('Deux postes portent le même nom.')
  })

  it('refuse un poste sans nom', async () => {
    expect((await check(CreateTeamDto, { ...base, positions: ['Parking', '  '] })).messages).toContain('Un poste n’a pas de nom.')
  })

  it('accepte de retirer le responsable (null)', async () => {
    expect((await check(CreateTeamDto, { ...base, positions: [], leaderId: null })).errors).toEqual([])
  })
})

describe('CreateUnavailabilityDto', () => {
  it('un jour qui n’existe pas est refusé avant la base', async () => {
    const service = new UnavailabilitiesService({} as never)
    const member = { id: 'u', email: 'x@exemple.fr', role: 'member' as const, personId: 'x' }
    for (const days of [{ startDate: '2027-02-30', endDate: '2027-03-02' }, { startDate: '2027-02-01', endDate: '2027-02-30' }]) await expect(service.create(member, days)).rejects.toThrow('Date invalide.')
  })

  it('accepte des dates AAAA-MM-JJ et nettoie la raison', async () => {
    const r = await check(CreateUnavailabilityDto, { startDate: '2027-02-01', endDate: '2027-02-03', reason: ' Vacances ' })
    expect(r.errors).toEqual([])
    expect(r.dto.reason).toBe('Vacances')
  })

  it('refuse une date dans un autre format', async () => {
    expect((await check(CreateUnavailabilityDto, { startDate: '01/02/2027', endDate: '2027-02-03' })).errors).toEqual(['startDate'])
  })
})
