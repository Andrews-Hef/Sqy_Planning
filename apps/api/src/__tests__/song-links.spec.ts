import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createValidationPipe } from '../common/validation.pipe'
import type { PrismaService } from '../prisma/prisma.service'
import { ArrangementsService, CreateArrangementDto, UpdateArrangementDto } from '../services/arrangements.controller'
import { CreateSongDto, ImportSongsDto, SongsService, UpdateSongDto } from '../services/songs.controller'

const REFUSED = 'Le lien doit être une adresse http:// ou https://.'
const invalid = ['javascript:alert(1)', 'data:text/html,x', 'exemple.fr', 'voir le classeur', 'https://', 'https://localhost', 'https://exemple.fr@autre.fr', 'ftp://exemple.fr']
/** Typed before links were checked. */
const OLD = 'classeur bleu, page 12'

const pipe = createValidationPipe()
const parse = <T extends object>(metatype: new () => T, body: object): Promise<T> => pipe.transform(body, { type: 'body', metatype })
const messages = (metatype: new () => object, body: object): Promise<string[]> =>
  parse(metatype, body).then(
    () => [],
    (e) => e.getResponse().message,
  )

const sections = [{ type: 'refrain', text: 'Paroles inventées' }]
const song = { title: 'Chant inventé', sections }

describe('création', () => {
  it.each([
    ['chant', CreateSongDto, song],
    ['arrangement', CreateArrangementDto, { name: 'Acoustique' }],
  ])('%s : lien facultatif, vide ou en http(s)', async (_, dto, body) => {
    expect(await messages(dto, body)).toEqual([])
    for (const link of ['', '  ', 'http://exemple.fr', ' https://exemple.fr/a?b=1#c ']) expect(await messages(dto, { ...body, link }), link).toEqual([])
    for (const link of invalid) expect(await messages(dto, { ...body, link }), link).toEqual([REFUSED])
    expect(await messages(dto, { ...body, link: null })).toHaveLength(1)
  })
})

describe('import', () => {
  it('ne transporte aucun lien', async () => {
    expect(await messages(ImportSongsDto, { songs: [song] })).toEqual([])
    expect(await messages(ImportSongsDto, { songs: [{ ...song, link: 'https://exemple.fr' }] })).toEqual(['Champ non reconnu : « link ».'])
  })
})

describe('modification', () => {
  const update = vi.fn(async (_: { data: object }) => row)
  const row = { id: 's1', title: 'Chant inventé', author: '', ccli: '', sections: [], arrangements: [{ id: 'a1', name: 'Principal', key: '', tempo: null, link: OLD, chart: '', position: 0 }] }
  const tx = { $queryRaw: async () => [], song: { findUnique: async () => row, findUniqueOrThrow: async () => row, update }, arrangement: { update } }
  const prisma = { ...tx, $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } as unknown as PrismaService
  const saves: [string, (body: object) => Promise<unknown>][] = [
    ['chant', async (body) => new SongsService(prisma).update('s1', await parse(UpdateSongDto, body))],
    ['arrangement', async (body) => new ArrangementsService(prisma).update('s1', 'a1', await parse(UpdateArrangementDto, body))],
  ]
  beforeEach(() => update.mockClear())

  it.each(saves)('%s : un ancien lien invalide n’empêche pas d’enregistrer le reste', async (_, save) => {
    await expect(save({ key: 'Sol' })).resolves.toMatchObject({ link: OLD })
    await save({ key: 'Sol', link: OLD })
    expect(JSON.stringify(update.mock.calls[1][0].data)).toContain(OLD)
  })

  it.each(saves)('%s : refuse un nouveau lien invalide, sans rien enregistrer', async (_, save) => {
    for (const link of [...invalid, `${OLD} bis`]) await expect(save({ key: 'Sol', link }), link).rejects.toThrow(REFUSED)
    expect(update).not.toHaveBeenCalled()
  })

  it.each(saves)('%s : accepte une adresse et un lien vidé, refuse null', async (_, save) => {
    await save({ link: ' https://exemple.fr ' })
    expect(JSON.stringify(update.mock.calls[0][0].data)).toContain('"link":"https://exemple.fr"')
    await save({ link: '' })
    expect(JSON.stringify(update.mock.calls[1][0].data)).toContain('"link":""')
    await expect(save({ link: null })).rejects.toThrow()
  })

  it('un chant supprimé pendant la modification est introuvable, sans erreur interne', async () => {
    const deleting = { song: { findUnique: async () => ({ ...row, arrangements: [] }) } } as unknown as PrismaService
    await expect(new SongsService(deleting).update('s1', { key: 'Sol' })).rejects.toThrow('Chant introuvable')
    // Deleted between Prisma's write and the reading that follows.
    const deleted = { song: { findUnique: async () => row, update: async () => null } } as unknown as PrismaService
    await expect(new SongsService(deleted).update('s1', { key: 'Sol' })).rejects.toThrow('Élément introuvable')
  })
})
