import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { describe, expect, it } from 'vitest'
import { toSections } from '../common/mappers'
import { checkSections, CreateSongDto, UpdateSongDto } from '../services/songs.controller'

type Ctor<T> = new () => T

/** Validates a body like the global ValidationPipe; returns the transformed DTO and failing properties. */
async function check<T extends object>(cls: Ctor<T>, body: object) {
  const dto = plainToInstance(cls, body)
  const errs = await validate(dto, { whitelist: true, forbidNonWhitelisted: true })
  return { dto, errors: errs.map((e) => e.property), messages: errs.flatMap((e) => Object.values(e.constraints ?? {})) }
}

const refrain = { type: 'refrain' as const, text: 'Chantons ensemble\nÀ pleine voix' }

describe('CreateSongDto', () => {
  it('accepte un chant avec titre et sections', async () => {
    const r = await check(CreateSongDto, { title: '  Été clair ', sections: [{ type: 'couplet', number: 2, text: 'Ô joie' }, refrain] })
    expect(r.errors).toEqual([])
    expect(r.dto.title).toBe('Été clair')
  })

  it('exige un titre et la liste des sections', async () => {
    expect((await check(CreateSongDto, { title: '  ', sections: [refrain] })).messages).toContain('Le titre est obligatoire.')
    expect((await check(CreateSongDto, { title: 'A' })).errors).toEqual(['sections'])
    expect((await check(CreateSongDto, { title: 'A' })).messages).toContain('Ajoutez au moins une section avec des paroles.')
  })

  it('refuse un type inconnu, un numéro invalide et l’ancien champ lyrics', async () => {
    expect((await check(CreateSongDto, { title: 'A', sections: [{ type: 'chorus', text: 'x' }] })).errors).toEqual(['sections'])
    expect((await check(CreateSongDto, { title: 'A', sections: [{ type: 'couplet', number: 0, text: 'x' }] })).errors).toEqual(['sections'])
    for (const repeat of [0, 1, 100, 1.5]) expect((await check(CreateSongDto, { title: 'A', sections: [{ ...refrain, repeat }] })).errors).toEqual(['sections'])
    expect((await check(CreateSongDto, { title: 'A', sections: [{ ...refrain, repeat: 2 }] })).errors).toEqual([])
    expect((await check(CreateSongDto, { title: 'A', sections: [refrain], lyrics: 'x' })).errors).toEqual(['lyrics'])
  })

  it('accepte d’anciennes paroles longues dans une seule section (20 000 caractères, comme avant)', async () => {
    const long = (n: number) => ({ sections: [{ type: 'autre', text: 'a'.repeat(n) }] })
    expect((await check(UpdateSongDto, long(20_000))).errors).toEqual([])
    expect((await check(UpdateSongDto, long(20_001))).errors).toEqual(['sections'])
  })

  it('accepte une modification sans sections (titre seul)', async () => {
    expect((await check(UpdateSongDto, { title: 'Nouveau titre' })).errors).toEqual([])
  })
})

describe('checkSections', () => {
  it('refuse un nouveau chant sans section remplie', () => {
    expect(checkSections([])).toEqual({ error: 'Ajoutez au moins une section avec des paroles.' })
    expect(checkSections([{ type: 'couplet', text: '  \n ' }])).toEqual({ error: 'Ajoutez au moins une section avec des paroles.' })
  })

  it('retire les sections vides et garde le texte tel quel', () => {
    const text = '  Ô matin léger\n\nça éclaire  '
    expect(checkSections([{ type: 'intro', text: ' ' }, { type: 'couplet', number: 1, text }])).toEqual({ sections: [{ type: 'couplet', number: 1, text }] })
  })

  it('limite le nombre de sections', () => {
    expect(checkSections(Array.from({ length: 61 }, () => refrain))).toEqual({ error: 'Un chant a au plus 60 sections.' })
  })

  it('laisse un ancien chant sans paroles le rester', () => {
    expect(checkSections([], [])).toEqual({ sections: [] })
    expect(checkSections([], [{ type: 'autre', text: '  ' }])).toEqual({ sections: [] })
  })

  it('n’efface pas les paroles d’un chant qui en avait', () => {
    expect(checkSections([], [refrain])).toEqual({ error: 'Ajoutez au moins une section avec des paroles.' })
  })
})

describe('toSections', () => {
  it('lit une section « autre » issue de la migration, accents et lignes vides compris', () => {
    const text = 'Couplet 1\nÔ cœur léger\n\n\nRefrain\nNoël « joie »\n'
    expect(toSections([{ type: 'autre', text }])).toEqual([{ type: 'autre', text }])
  })

  it('renvoie une liste vide pour un ancien chant sans paroles ou un JSON inattendu', () => {
    expect(toSections([])).toEqual([])
    expect(toSections(null)).toEqual([])
    expect(toSections({ type: 'autre', text: 'x' })).toEqual([])
  })

  it('ignore les éléments mal formés et les numéros invalides', () => {
    expect(toSections([{ type: 'refrain', text: 'a', number: 0 }, { type: 'x', text: 'b' }, { type: 'pont' }, 'c', { type: 'couplet', number: 3, text: 'd' }])).toEqual([
      { type: 'refrain', text: 'a' },
      { type: 'couplet', number: 3, text: 'd' },
    ])
  })
})
