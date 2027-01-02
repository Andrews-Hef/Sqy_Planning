import 'reflect-metadata'
import { ForbiddenException, type BadRequestException, type ExecutionContext, type Type } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { CustomField, CustomValue } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { RolesGuard } from '../auth/guards'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import { createValidationPipe } from '../common/validation.pipe'
import type { OrganizationService } from '../organization/organization.controller'
import { customColumns, nameRefusal, optionsRefusal, readInput, removalRefusal, TEXT_MAX, toCustomValue } from '../people/custom-fields'
import { CreateCustomFieldDto, CustomFieldsController, CustomValueDto, UpdateCustomFieldDto } from '../people/custom-fields.controller'
import type { PrismaService } from '../prisma/prisma.service'

const field = (type: CustomField['type'], patch: Partial<CustomField> = {}): CustomField => ({ id: type, name: `Champ ${type}`, type, options: [], ...patch })
const CHOICE = field('choice', { options: [{ id: 'o1', name: 'Matin' }, { id: 'o2', name: 'Soir' }] })
const LANGUAGES = field('choices', { options: [{ id: 'l2', name: 'Français' }, { id: 'l1', name: 'Anglais, oral' }, { id: 'l3', name: 'Créole' }] })

/** What a value becomes once stored, then read again; undefined when it empties the field. */
function stored(f: CustomField, value: unknown): CustomValue | undefined {
  const read = readInput(f, value)
  if ('error' in read) throw new Error(read.error)
  if (!read.stored) return undefined
  const { choices, ...columns } = read.stored
  expect(Object.values(columns).filter((c) => c !== null)).toHaveLength(choices.length ? 0 : 1)
  return toCustomValue(read.stored)
}
const refusal = (f: CustomField, value: unknown) => {
  const read = readInput(f, value)
  return 'error' in read ? read.error : undefined
}

describe('valeur d’un champ', () => {
  it('se relit comme elle a été saisie, « non » compris', () => {
    expect(stored(field('text'), '  Graphiste ')).toBe('Graphiste')
    expect(stored(field('date'), '2024-02-29')).toBe('2024-02-29')
    expect(stored(field('boolean'), true)).toBe(true)
    expect(stored(field('boolean'), false)).toBe(false)
    expect(stored(CHOICE, 'o2')).toBe('o2')
    expect(stored(LANGUAGES, ['l2'])).toEqual(['l2'])
  })

  it('se vide avec null, ou un texte blanc ; « non » n’est pas « pas renseigné »', () => {
    for (const f of [field('text'), field('date'), field('boolean'), CHOICE, LANGUAGES]) expect(stored(f, null)).toBeUndefined()
    expect(stored(LANGUAGES, [])).toBeUndefined()
    expect(stored(field('text'), '   ')).toBeUndefined()
    expect(stored(field('boolean'), false)).not.toBeUndefined()
  })

  it.each([
    ['text', [true, 3, undefined, 'a\nb', 'a\u0000b', 'x'.repeat(TEXT_MAX + 1)]],
    ['date', [true, undefined, '', '2026-02-29', '2026-13-01', '0202-01-01', '2101-01-01', '01/02/2026', '2026-01-01T10:00:00Z']],
    ['boolean', ['true', 'non', '', 0, 1, undefined]],
  ] as const)('%s : refuse ce qui n’est pas de son type', (type, values) => {
    for (const value of values) expect(refusal(field(type), value), String(value)).toMatch(new RegExp(`^Champ ${type} : `))
  })

  it('choix : seulement un choix de ce champ, par son identifiant', () => {
    for (const value of ['Matin', 'o3', '', true, undefined]) expect(refusal(CHOICE, value)).toBe('Champ choice : ce choix n’existe pas ou plus.')
  })

  it('plusieurs choix : chacun une fois, toujours dans le même ordre ; une liste seulement', () => {
    expect(stored(LANGUAGES, ['l3', 'l1', 'l3'])).toEqual(['l1', 'l3'])
    for (const value of ['l1', true, undefined, ['l1', 'l2', 'l3', 'l1']]) expect(refusal(LANGUAGES, value)).toBe('Champ choices : liste de choix attendue.')
    for (const value of [['Créole'], ['l1', 'x'], [null], [['l1']]]) expect(refusal(LANGUAGES, value)).toBe('Champ choices : un de ces choix n’existe pas ou plus.')
  })

  it('choix vidés pendant la lecture : le champ n’est pas renseigné, et ne devient pas « non »', () => {
    expect(toCustomValue({ text: null, date: null, flag: null, optionId: null, choices: [] })).toBeUndefined()
  })
})

describe('définition d’un champ', () => {
  it('deux champs ne portent pas le même nom, aux accents, à la casse et aux espaces près', () => {
    expect(nameRefusal('METIER', ['Âge', 'Métier'])).toContain('déjà')
    expect(nameRefusal('Permis  B', ['permis b'])).toContain('déjà')
    expect(nameRefusal('Permis A', ['Permis B'])).toBeNull()
  })

  it('ni celui d’un champ que toute fiche a déjà', () => {
    for (const name of ['notes', 'remarques', 'Telephone', 'Date de naissance']) expect(nameRefusal(name, [])).toContain('ont déjà')
  })

  it('une liste a au moins un choix, sans doublon ; les autres types n’en ont pas', () => {
    expect(optionsRefusal('choice', [])).toBe('Ajoutez au moins un choix.')
    expect(optionsRefusal('choice', [{ name: 'Été' }, { name: 'ete' }])).toContain('figure deux fois')
    expect(optionsRefusal('choice', [{ id: 'x', name: 'A' }, { id: 'x', name: 'B' }])).toContain('doublon')
    expect(optionsRefusal('choice', [{ name: 'A+' }, { name: 'A-' }])).toBeNull()
    expect(optionsRefusal('choices', [])).toBe('Ajoutez au moins un choix.')
    expect(optionsRefusal('choices', [{ name: 'A' }, { name: 'B' }])).toBeNull()
    expect(optionsRefusal('text', [{ name: 'A' }])).toContain('Seul un champ')
    expect(optionsRefusal('text', [])).toBeNull()
  })

  it('un choix utilisé ne se retire pas : le refus dit combien de fiches', () => {
    expect(removalRefusal(CHOICE.options, new Map())).toBeNull()
    const refused = removalRefusal(CHOICE.options, new Map([['o1', 3], ['o2', 1]]))
    expect(refused).toContain('« Matin » (3 fiches), « Soir » (1 fiche)')
  })
})

describe('export CSV', () => {
  it('une colonne par champ, vide si rien n’est renseigné', () => {
    const { headers, cellsOf } = customColumns({
      fields: [field('text'), field('date'), field('boolean'), CHOICE, LANGUAGES],
      values: [
        { personId: 'p1', fieldId: 'text', value: 'Graphiste' },
        { personId: 'p1', fieldId: 'date', value: '2026-09-06' },
        { personId: 'p1', fieldId: 'boolean', value: false },
        { personId: 'p1', fieldId: 'choice', value: 'o1' },
        { personId: 'p1', fieldId: 'choices', value: ['l1', 'l2'] },
        { personId: 'p2', fieldId: 'boolean', value: true },
      ],
    })
    expect(headers).toEqual(['Champ text', 'Champ date', 'Champ boolean', 'Champ choice', 'Champ choices'])
    expect(cellsOf('p1')).toEqual(['Graphiste', '06/09/2026', 'Non', 'Matin', 'Français, "Anglais, oral"'])
    expect(cellsOf('p2')).toEqual(['', '', 'Oui', '', ''])
    expect(cellsOf('p3')).toEqual(['', '', '', '', ''])
  })
})

describe('requête', () => {
  const messages = (metatype: Type, body: object) =>
    createValidationPipe()
      .transform(body, { type: 'body', metatype })
      .then(() => undefined, (err: BadRequestException) => (err.getResponse() as { message: string[] }).message)

  it('borne le nom, le type et la liste de choix', async () => {
    expect(await messages(CreateCustomFieldDto, { name: ' ', type: 'text' })).toEqual(['Le nom du champ est obligatoire.'])
    expect(await messages(CreateCustomFieldDto, { name: 'x'.repeat(61), type: 'text' })).toEqual(['Texte trop long (60 caractères au plus).'])
    expect(await messages(CreateCustomFieldDto, { name: 'a\nb', type: 'text' })).toEqual(['Nom : format invalide.'])
    expect(await messages(CreateCustomFieldDto, { name: 'A', type: 'nombre' })).toEqual(['Type : choix non reconnu.'])
    const options = Array.from({ length: 31 }, (_, i) => ({ name: `Choix ${i}` }))
    expect(await messages(CreateCustomFieldDto, { name: 'A', type: 'choice', options })).toEqual(['Choix : 30 au maximum dans la liste.'])
    expect(await messages(CreateCustomFieldDto, { name: 'A', type: 'choice', options: [{ name: '' }] })).toEqual(['Choix 1 : Un choix ne peut pas être vide.'])
  })

  it('refuse de changer le type après la création', async () => {
    expect(await messages(UpdateCustomFieldDto, { name: 'A', type: 'date' })).toEqual(['Champ non reconnu : « type ».'])
    expect(await messages(UpdateCustomFieldDto, { name: 'A' })).toBeUndefined()
  })

  it('une valeur est un texte, oui, non, une liste ou null', async () => {
    for (const value of ['x', true, false, ['x'], null]) expect(await messages(CustomValueDto, { fieldId: 'c1', value, previous: value })).toBeUndefined()
    for (const value of [3, {}, 'x'.repeat(201)]) {
      expect(await messages(CustomValueDto, { fieldId: 'c1', value })).toHaveLength(1)
      expect(await messages(CustomValueDto, { fieldId: 'c1', value: 'x', previous: value })).toHaveLength(1)
    }
    expect(await messages(CustomValueDto, { fieldId: 'c\u0000', value: 'x' })).toMatch('caractère illisible')
  })
})

describe('droits', () => {
  it.each(['create', 'update', 'move', 'remove'] as const)('%s : admins seulement', (handler) => {
    const can = (role: string) =>
      new RolesGuard(new Reflector()).canActivate({
        getHandler: () => CustomFieldsController.prototype[handler],
        getClass: () => CustomFieldsController,
        switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
      } as unknown as ExecutionContext)
    expect(() => can('member')).toThrow(ForbiddenException)
    expect(can('admin')).toBe(true)
  })

  it('/bootstrap : rien pour un membre, ni nom ni valeur, même les siennes, et les tables ne sont pas lues', async () => {
    const read: string[] = []
    const rows: Record<string, object[]> = {
      customField: [{ id: 'c1', name: 'NOM-PRIVE', type: 'text', position: 0, options: [] }],
      customValue: [{ personId: 'p1', fieldId: 'c1', text: 'VALEUR-PRIVEE', date: null, flag: null, optionId: null }],
      customValueChoice: [],
    }
    const prisma = new Proxy({}, { get: (_, table: string) => table === '$queryRaw' ? async () => [] : ({ findMany: async () => (read.push(table), rows[table] ?? []), groupBy: async () => [] }) }) as unknown as PrismaService
    const load = (role: 'admin' | 'member') =>
      new BootstrapService(prisma, { get: async () => ({}) } as unknown as OrganizationService).load({ id: 'u1', personId: 'p1', email: 'x@exemple.fr', role })

    const member = await load('member')
    expect(JSON.stringify(member)).not.toMatch(/PRIVE|custom/i)
    expect(read.filter((t) => t.startsWith('custom'))).toEqual([])
    expect(await load('admin')).toMatchObject({ customFields: [{ id: 'c1', name: 'NOM-PRIVE', type: 'text', options: [] }], customValues: [{ personId: 'p1', fieldId: 'c1', value: 'VALEUR-PRIVEE' }] })
  })
})
