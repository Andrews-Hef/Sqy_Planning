import { BadRequestException, ForbiddenException, type ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { Person } from '@rassemble/shared'
import { describe, expect, it, vi } from 'vitest'
import { RolesGuard } from '../auth/guards'
import { decodeCsv, neutralize, parseCsv, toCsv, unneutralize } from '../people/csv'
import { PeopleImportController, PeopleImportService } from '../people/import.controller'
import { analyzeImport, MAX_ROWS, parseDate, peopleCsv, readFile, suggestMapping, type ExistingPerson } from '../people/import'
import type { PrismaService } from '../prisma/prisma.service'

const b64 = (s: string | Uint8Array) => Buffer.from(s).toString('base64')
const TODAY = '2026-12-21'

/** Windows-1252 bytes of a Latin-1-range string (enough for French accents). */
const cp1252 = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)))

describe('lecteur CSV', () => {
  it('détecte la virgule et le point-virgule', () => {
    expect(parseCsv('Prénom,Nom\nAnne,Leroy\n')).toEqual({ delimiter: ',', rows: [['Prénom', 'Nom'], ['Anne', 'Leroy']], lines: [1, 2] })
    expect(parseCsv('Prénom;Nom\r\nAnne;Leroy, fils\r\n').rows).toEqual([['Prénom', 'Nom'], ['Anne', 'Leroy, fils']])
  })

  it('gère les guillemets, les guillemets doublés et les retours à la ligne dans une cellule', () => {
    const { rows, lines } = parseCsv('Nom;Notes;Ville\n"Leroy";"Dit ""Toto"";\nvient le dimanche";Lyon\nMartin;;Nantes')
    expect(rows[1]).toEqual(['Leroy', 'Dit "Toto";\nvient le dimanche', 'Lyon'])
    expect(rows[2]).toEqual(['Martin', '', 'Nantes'])
    expect(lines).toEqual([1, 2, 4])
  })

  it('ignore les lignes vides et refuse un guillemet non fermé', () => {
    expect(parseCsv('a;b\n\n;\n1;2\n').rows).toEqual([['a', 'b'], ['1', '2']])
    expect(() => parseCsv('a;b\n"1;2\n')).toThrow('Guillemet non fermé à partir de la ligne 2')
  })

  it('lit l’UTF-8 avec ou sans BOM, et le Windows-1252', () => {
    const text = 'Prénom;Nom\nHélène;Lefèvre-Bœuf\n'
    expect(decodeCsv(new Uint8Array(Buffer.from(text)))).toEqual({ text, encoding: 'utf-8' })
    expect(decodeCsv(new Uint8Array(Buffer.from('\uFEFF' + text)))).toEqual({ text, encoding: 'utf-8' })
    // 0x9C is "œ" in Windows-1252: not valid UTF-8.
    const bytes = cp1252('Prénom;Nom\nHélène;Lefèvre-B\u009Cuf\n')
    expect(decodeCsv(bytes)).toEqual({ text, encoding: 'windows-1252' })
  })
})

describe('dates', () => {
  it('lit JJ/MM/AAAA et AAAA-MM-JJ', () => {
    expect(parseDate('05/03/1984')).toBe('1984-03-05')
    expect(parseDate('5/3/1984')).toBe('1984-03-05')
    expect(parseDate('1984-03-05')).toBe('1984-03-05')
    expect(parseDate('29/02/2024')).toBe('2024-02-29')
  })

  it('refuse une date impossible sans jamais inverser jour et mois', () => {
    expect(parseDate('03/25/1990')).toEqual({ error: 'cette date n’existe pas' })
    expect(parseDate('31/04/1990')).toEqual({ error: 'cette date n’existe pas' })
    expect(parseDate('29/02/2023')).toEqual({ error: 'cette date n’existe pas' })
    expect(parseDate('1990-13-01')).toEqual({ error: 'cette date n’existe pas' })
    expect(parseDate('12.03.1990')).toHaveProperty('error')
    expect(parseDate('1990/03/12')).toHaveProperty('error')
    // 04/05 is always 4 May, never 5 April.
    expect(parseDate('04/05/1990')).toBe('1990-05-04')
  })
})

const read = (csv: string) => readFile(b64(csv))
const analyze = (csv: string, existing: ExistingPerson[] = [], defaultGender?: 'F' | 'M') => {
  const file = read(csv)
  return analyzeImport(file, suggestMapping(file.headers), existing, { today: TODAY, defaultGender })
}

describe('analyse des lignes', () => {
  it('refuse un fichier abîmé, que la base ne pourrait pas garder', () => {
    expect(() => read('Nom;Prénom\nLe\0roy;Anne\n')).toThrow('caractères illisibles')
  })

  it('propose les colonnes d’après les titres, accents et casse ignorés', () => {
    expect(suggestMapping(['NOM', 'prenom', 'Courriel', 'Tél', 'Date de naissance', 'Inconnue'])).toEqual({ lastName: 0, firstName: 1, email: 2, phone: 3, birthdate: 4 })
  })

  it('donne la raison de chaque erreur', () => {
    const rows = analyze('Prénom;Nom;Genre;E-mail;Date de naissance\n;Leroy;F;anne@;31/02/1990\nAnne;Leroy;X;;\nLéa;Roux;F;;01/01/2030\n')
    expect(rows.map((r) => r.status)).toEqual(['error', 'error', 'error'])
    expect(rows[0].errors).toEqual(['Prénom manquant.', 'E-mail invalide.', 'Date de naissance : cette date n’existe pas.'])
    expect(rows[1].errors).toEqual(['Genre non reconnu (F ou M).'])
    expect(rows[2].errors).toEqual(['Date de naissance : date dans le futur.'])
  })

  it('demande un genre par défaut quand il manque', () => {
    expect(analyze('Prénom;Nom\nAnne;Leroy\n')[0].errors).toEqual(['Genre non renseigné : choisissez une valeur par défaut.'])
    expect(analyze('Prénom;Nom\nAnne;Leroy\n', [], 'F')[0]).toMatchObject({ status: 'ready', data: { gender: 'F', status: 'visiteur', joinedAt: TODAY } })
  })

  it('ne confond pas deux noms différents écrits dans un autre alphabet', () => {
    const rows = [['سارة', 'حداد'], ['伟', '王'], ['伟', '王']]
    const r = analyzeImport({ rows, lines: [2, 3, 4] }, { firstName: 0, lastName: 1 }, [], { today: TODAY, defaultGender: 'F' })
    expect(r.map((x) => x.status)).toEqual(['ready', 'ready', 'duplicate'])
  })

  it('repère les doublons par e-mail ou par nom sans accents, dans la base et dans le fichier', () => {
    const existing = [{ id: 'p1', firstName: 'Hélène', lastName: 'Lefèvre', email: 'helene@exemple.fr' }]
    const rows = analyze(
      'Prénom;Nom;Genre;E-mail\nHELENE;lefevre;F;\nZoé;Petit;F;HELENE@exemple.fr\nMarc;Durand;M;marc@exemple.fr\nMarc;Durand;M;\nLuc;Blanc;M;marc@exemple.fr\nAna;Gomez;F;\n',
      existing,
    )
    expect(rows.map((r) => r.status)).toEqual(['duplicate', 'duplicate', 'ready', 'duplicate', 'duplicate', 'ready'])
    expect(rows[0].duplicateOf).toEqual({ name: 'Hélène Lefèvre', reason: 'name' })
    expect(rows[1].duplicateOf).toEqual({ name: 'Hélène Lefèvre', reason: 'email' })
    expect(rows[3].duplicateOf).toEqual({ name: 'Marc Durand', reason: 'name', line: 4 })
    expect(rows[4].duplicateOf).toEqual({ name: 'Marc Durand', reason: 'email', line: 4 })
  })

  it('limite un import à 1 000 lignes', () => {
    const csv = (n: number) => 'Prénom;Nom\n' + 'Anne;Leroy\n'.repeat(n)
    expect(read(csv(MAX_ROWS)).rows).toHaveLength(MAX_ROWS)
    expect(() => read(csv(MAX_ROWS + 1))).toThrow('1000 au maximum')
  })
})

describe('export', () => {
  it('neutralise les formules', () => {
    expect(neutralize('=SOMME(A1)')).toBe("'=SOMME(A1)")
    expect(neutralize('@cmd')).toBe("'@cmd")
    expect(neutralize('-2')).toBe("'-2")
    expect(neutralize('+33 6 12 34 56 78')).toBe("'+33 6 12 34 56 78")
    expect(neutralize('Anne')).toBe('Anne')
    expect(unneutralize("'+33 6 12 34 56 78")).toBe('+33 6 12 34 56 78')
    // A text that already starts like a neutralised one comes back whole too.
    for (const value of ["'=1+1", "''-2", "'cause", "'"]) expect(unneutralize(neutralize(value)), value).toBe(value)
    expect(toCsv([['=1+1', 'a"b']])).toBe('\uFEFF"\'=1+1";"a""b"\r\n')
  })

  it('aller-retour : l’export réimporté redonne les mêmes fiches, +33 intact', () => {
    const people: Person[] = [
      {
        id: 'p1',
        firstName: 'Hélène',
        lastName: 'Lefèvre',
        gender: 'F',
        email: 'helene@exemple.fr',
        phone: '+33 6 12 34 56 78',
        address: '3 rue des Lilas; bât. "B"',
        city: 'Lyon',
        birthdate: '1984-03-05',
        status: 'participant',
        tags: ['Louange', 'Accueil'],
        joinedAt: '2015-09-13',
        notes: 'Ligne 1\nLigne 2',
      },
      { id: 'p2', firstName: '=Bob', lastName: '@Malin', gender: 'M', email: '', phone: '-12', address: '', city: '', status: 'visiteur', tags: [], joinedAt: '2020-01-02' },
    ]
    const csv = peopleCsv(people, { headers: ['Portable', 'Métier'], cellsOf: (id) => (id === 'p1' ? ['06 99 99 99 99', '=1+1'] : ['', '']) })
    expect(csv).toContain('"\'=1+1"')
    expect(csv).toContain('"\'+33 6 12 34 56 78"')
    const rows = analyze(csv)
    expect(rows.map((r) => r.status)).toEqual(['ready', 'ready'])
    expect(rows.map((r) => r.data)).toEqual(people.map(({ id: _id, notes, ...p }) => ({ ...p, ...(notes && { notes }) })))
  })
})

describe('écriture', () => {
  function service(existing: ExistingPerson[] = []) {
    const createMany = vi.fn(async ({ data }: { data: unknown[] }) => ({ count: data.length }))
    const tx = { person: { findMany: vi.fn(async () => existing), createMany }, $executeRaw: vi.fn(async () => 1) }
    const prisma = { ...tx, $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)) }
    return { svc: new PeopleImportService(prisma as unknown as PrismaService), createMany, prisma }
  }
  const mapping = { firstName: 0, lastName: 1, gender: 2, email: 3 }

  it('crée tout en une seule écriture dans une transaction, doublons ignorés par défaut', async () => {
    const { svc, createMany, prisma } = service([{ id: 'p1', firstName: 'Anne', lastName: 'Leroy', email: '' }])
    const result = await svc.import({ file: b64('Prénom;Nom;Genre;E-mail\nAnne;Leroy;F;\nMarc;Durand;M;marc@exemple.fr\n'), mapping })
    expect(result).toEqual({ created: 1, skippedDuplicates: 1 })
    expect(prisma.$transaction).toHaveBeenCalledTimes(1)
    expect(createMany).toHaveBeenCalledTimes(1)
    expect(createMany.mock.calls[0][0].data).toMatchObject([{ firstName: 'Marc', lastName: 'Durand', email: 'marc@exemple.fr' }])
  })

  it('crée un doublon seulement s’il est coché, sans toucher la fiche existante', async () => {
    const { svc, createMany } = service([{ id: 'p1', firstName: 'Anne', lastName: 'Leroy', email: '' }])
    expect(await svc.import({ file: b64('Prénom;Nom;Genre;E-mail\nAnne;Leroy;F;\n'), mapping, includeDuplicates: [2] })).toEqual({ created: 1, skippedDuplicates: 0 })
    expect(createMany.mock.calls[0][0].data[0]).not.toHaveProperty('id')
  })

  it('ne crée rien si une seule ligne est en erreur', async () => {
    const { svc, createMany } = service()
    const file = b64('Prénom;Nom;Genre;E-mail\nAnne;Leroy;F;\nMarc;;M;\nLéa;Roux;F;\n')
    await expect(svc.import({ file, mapping })).rejects.toThrow('1 ligne en erreur (ligne 3) : aucune fiche n’a été créée.')
    expect(createMany).not.toHaveBeenCalled()
  })

  it('refuse une correspondance incomplète ou incohérente', async () => {
    const { svc } = service()
    await expect(svc.import({ file: b64('A;B\n1;2\n'), mapping: { firstName: 0 } })).rejects.toThrow('Associez une colonne au nom.')
    await expect(svc.import({ file: b64('A;B\n1;2\n'), mapping: { firstName: 0, lastName: 0 } })).rejects.toThrow('La même colonne')
    await expect(svc.import({ file: b64('A;B\n1;2\n'), mapping: { firstName: 0, lastName: 5 } })).rejects.toThrow(BadRequestException)
  })
})

describe('droits', () => {
  const ctx = (role: string, handler: unknown) =>
    ({
      getHandler: () => handler,
      getClass: () => PeopleImportController,
      switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
    }) as unknown as ExecutionContext
  const guard = new RolesGuard(new Reflector())
  const routes = ['importPeople', 'preview', 'exportCsv', 'template'] as const

  it('refuse l’import, l’aperçu, l’export et le modèle à un membre', () => {
    for (const r of routes) expect(() => guard.canActivate(ctx('member', PeopleImportController.prototype[r]))).toThrow(ForbiddenException)
  })

  it('les autorise à un admin', () => {
    for (const r of routes) expect(guard.canActivate(ctx('admin', PeopleImportController.prototype[r]))).toBe(true)
  })
})
