import { BadRequestException, ConflictException, ForbiddenException, type ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { CustomField, Person, PersonCustomValue } from '@rassemble/shared'
import { describe, expect, it, vi } from 'vitest'
import { EMAIL_REFUSED } from '../common/email'
import { RolesGuard } from '../auth/guards'
import { decodeCsv, neutralize, parseCsv, toCsv, unneutralize } from '../people/csv'
import { customColumns, importTargets, toCustomValue } from '../people/custom-fields'
import { PeopleImportController, PeopleImportService } from '../people/import.controller'
import { DEFAULT_CHOICES } from '../common/defaults'
import { analyzeImport, columnNotices, completePhone, mappingErrors, MAX_ROWS, parseDate, parseTags, peopleCsv, readFile, suggestMapping, type ExistingPerson } from '../people/import'
import type { PrismaService } from '../prisma/prisma.service'
import { ADMIN } from './users'

const b64 = (s: string | Uint8Array) => Buffer.from(s).toString('base64')
const { statuses } = DEFAULT_CHOICES
const TODAY = '2026-12-21'

/** Windows-1252 bytes of a Latin-1-range string (enough for French accents). */
const cp1252 = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)))

describe('lecteur CSV', () => {
  it('détecte la virgule et le point-virgule', () => {
    expect(parseCsv('\r\n \nPrénom;Nom\nAnne;Leroy\n')).toEqual({ delimiter: ';', rows: [['Prénom', 'Nom'], ['Anne', 'Leroy']], lines: [3, 4] })
    expect(parseCsv('Prénom,Nom\nAnne,Leroy\n')).toEqual({ delimiter: ',', rows: [['Prénom', 'Nom'], ['Anne', 'Leroy']], lines: [1, 2] })
    expect(parseCsv('Prénom;Nom\r\nAnne;Leroy, fils\r\n').rows).toEqual([['Prénom', 'Nom'], ['Anne', 'Leroy, fils']])
  })

  it('détecte la tabulation d’un copier-coller depuis un tableur', () => {
    expect(parseCsv('Prénom\tNom\tTags (a, b)\n\tLeroy\t"x\ty"\n')).toEqual({ delimiter: '\t', rows: [['Prénom', 'Nom', 'Tags (a, b)'], ['', 'Leroy', 'x\ty']], lines: [1, 2] })
    // Between quotes, a tab is text.
    expect(parseCsv('"Pré\t\tnom";Nom\nAnne;Leroy\n').delimiter).toBe(';')
  })

  it.each([
    ['sep=;\r\nNom;Tags, a, b\r\nLeroy;x\r\n', ';'],
    ['"sep=,"\nNom,"Tags; a; b"\nLeroy,x\n', ','],
    ['SEP=\t\nNom\tTags; a; b\nLeroy\tx\n', '\t'],
    ['sep=;;;\nNom;Tags\nLeroy;x\n', ';'],
  ])('suit la ligne « sep= » d’Excel sans la prendre pour les titres : %j', (text, delimiter) => {
    const file = parseCsv(text)
    expect(file.delimiter).toBe(delimiter)
    expect(file.rows.map((r) => r[0])).toEqual(['Nom', 'Leroy'])
    expect(file.rows.every((r) => r.length === 2)).toBe(true)
    // The numbers are still those of the file.
    expect(file.lines).toEqual([2, 3])
  })

  it('refuse un séparateur annoncé mais non géré ; plus bas, « sep=; » est une ligne comme une autre', () => {
    expect(() => parseCsv('sep=|\nNom|Prénom\n')).toThrow('Séparateur « | » non reconnu')
    expect(parseCsv('Nom,Notes\nsep=;,x\n').rows[1]).toEqual(['sep=;', 'x'])
  })

  it('lit l’UTF-16 dans les deux sens, avec ou sans BOM', () => {
    const text = 'Prénom\tNom\r\nHélène\tLefèvre-Bœuf\r\n'
    for (const start of ['\uFEFF', '']) {
      const le = Buffer.from(start + text, 'utf16le')
      expect(decodeCsv(new Uint8Array(le))).toEqual({ text, encoding: 'utf-16' })
      expect(decodeCsv(new Uint8Array(Buffer.from(le).swap16()))).toEqual({ text, encoding: 'utf-16' })
    }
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
    // The number of a day in a spreadsheet, or a year alone: said clearly, never converted.
    expect(parseDate('30746')).toEqual({ error: expect.stringContaining('« 30746 » est le numéro d’une date dans le tableur') })
    expect(parseDate('30746,5')).toEqual({ error: expect.stringContaining('numéro d’une date') })
    expect(parseDate('1984')).toEqual({ error: 'année seule, il manque le jour et le mois' })
    expect(parseDate('0')).toEqual({ error: expect.stringContaining('format non reconnu') })
    // 04/05 is always 4 May, never 5 April.
    expect(parseDate('04/05/1990')).toBe('1990-05-04')
  })
})

describe('étiquettes', () => {
  it('une étiquette entre guillemets garde ses virgules ; sans guillemets, rien ne change', () => {
    expect(parseTags('Louange, Accueil;Son | Louange,, ')).toEqual(['Louange', 'Accueil', 'Son'])
    expect(parseTags('Louange, "Son, lumière" ; "a ""b"" | c"')).toEqual(['Louange', 'Son, lumière', 'a "b" | c'])
  })

  it('des guillemets au milieu, ou jamais fermés, sont du texte', () => {
    expect(parseTags('dit "Zo", "Accueil, Son')).toEqual(['dit "Zo"', '"Accueil', 'Son'])
  })
})

describe('téléphones coupés par un tableur', () => {
  it.each([
    ['612345678', '0612345678'],
    ['6 12 34 56 78', '06 12 34 56 78'],
    ['33612345678', '+33612345678'],
    ['33 6 12 34 56 78', '+33 6 12 34 56 78'],
  ])('%s : probablement %s', (value, whole) => {
    expect(completePhone(value)).toBe(whole)
  })

  it.each(['0612345678', '06 12 34 56 78', '+33612345678', '0033612345678', '61234567', '6123456789', '012345678', '330612345678', '33012345678', '', '-12', 'poste 123456789', '612345678 / 698765432'])('%s : rien à proposer', (value) => {
    expect(completePhone(value)).toBeNull()
  })
})

const read = (csv: string) => readFile(b64(csv))
const analyze = (csv: string, existing: ExistingPerson[] = [], defaultGender?: 'F' | 'M') => {
  const file = read(csv)
  return analyzeImport(file, suggestMapping(file.headers), existing, { today: TODAY, statuses, defaultGender })
}

describe('analyse des lignes', () => {
  it('refuse un fichier abîmé, que la base ne pourrait pas garder', () => {
    expect(() => read('Nom;Prénom\nLe\0roy;Anne\n')).toThrow('caractères illisibles')
  })

  it('propose les colonnes d’après les titres, accents et casse ignorés', () => {
    expect(suggestMapping(['NOM', 'prenom', 'Courriel', 'Tél', 'Date de naissance', 'Inconnue'])).toEqual({ lastName: 0, firstName: 1, email: 2, phone: 3, birthdate: 4 })
  })

  it.each([
    ['lastName', ['Nom de famille', 'NOM']],
    ['firstName', ['Prénom(s)', 'Prénoms']],
    ['gender', ['Civilité', 'Sexe', 'H/F']],
    ['email', ['Mail', 'Courriel', 'Adresse e-mail', 'Mél.']],
    ['phone', ['Tél.', 'Portable', 'N° de téléphone', 'Tél. portable', 'Téléphone fixe']],
    ['birthdate', ['Né(e) le', 'Né/née le', 'Date de naissance (JJ/MM/AAAA)']],
    ['notes', ['Observations', 'Remarques']],
  ])('%s : reconnaît les titres courants', (field, titles) => {
    for (const title of titles) expect(suggestMapping([title]), title).toEqual({ [field]: 0 })
  })

  it('ne choisit pas entre deux colonnes possibles, et le dit', () => {
    const file = read('Prénom;Nom;Tél. fixe;Portable;Code postal;Vide\nAnne;Leroy;0100000000;0600000000;69003;\n')
    const mapping = suggestMapping(file.headers)
    expect(mapping).toEqual({ firstName: 0, lastName: 1 })
    expect(columnNotices(file, mapping)).toEqual([
      'Téléphone : plusieurs colonnes possibles (« Tél. fixe », « Portable »). Choisissez celle à importer.',
      'Non importé : « Code postal ». Pour garder une colonne, créez d’abord dans les Réglages un champ personnalisé du même nom.',
    ])
    expect(columnNotices(file, { ...mapping, phone: 3 })[0]).toBe('Téléphone : une seule colonne est importée, « Portable ». Autre possibilité : « Tél. fixe ».')
  })

  it('le nom exact du champ l’emporte, sauf s’il figure deux fois ; un code postal n’est jamais une adresse ni une ville', () => {
    expect(suggestMapping(['Portable', 'Téléphone'])).toEqual({ phone: 1 })
    expect(suggestMapping(['Nom', 'Nom'])).toEqual({})
    expect(suggestMapping(['Code postal', 'CP', 'Nom complet', 'Nom et prénom'])).toEqual({})
  })

  it('ne signale rien quand tout est importé, et signale une colonne remplie sans titre', () => {
    const file = read('Prénom;Nom;\nAnne;Leroy;\nMarc;Durand;;perdu\n')
    expect(columnNotices({ ...file, rows: file.rows.slice(0, 1) }, { firstName: 0, lastName: 1 })).toEqual([])
    expect(columnNotices(file, { firstName: 0, lastName: 1 })).toEqual([expect.stringContaining('Non importé : « Colonne 4 ».')])
  })

  it('signale un téléphone coupé, et ne le complète que si l’admin le demande', () => {
    const file = read('Prénom;Nom;Tél.\nAnne;Leroy;612345678\nMarc;Durand;06 00 00 00 00\nLéa;Roux;6,12E+08\n')
    const rows = (completePhones?: boolean) => analyzeImport(file, suggestMapping(file.headers), [], { today: TODAY, statuses, defaultGender: 'F', completePhones })
    expect(rows().map((r) => [r.status, r.data?.phone, r.cutPhone])).toEqual([['ready', '612345678', true], ['ready', '06 00 00 00 00', false], ['error', undefined, false]])
    expect(rows()[0].warnings).toEqual(['Téléphone : 612345678 semble incomplet (0612345678 ?).'])
    expect(rows()[2].errors).toEqual([expect.stringContaining('« 6,12E+08 » a été abrégé par le tableur')])
    expect(rows(true)[0]).toMatchObject({ data: { phone: '0612345678' }, person: { phone: '0612345678' }, warnings: ['Téléphone complété : 612345678 devient 0612345678.'], cutPhone: true })
    expect(rows(true)[1]).toMatchObject({ data: { phone: '06 00 00 00 00' }, warnings: [] })
  })

  it('signale un téléphone illisible ou incomplet, sans refuser un export de l’application', () => {
    const errors = (phone: string, keepDoubtful = false) => {
      const file = read(`Prénom;Nom;Téléphone\nAna;Né;${phone}\n`)
      return analyzeImport(file, suggestMapping(file.headers), [], { today: TODAY, statuses, keepDoubtful })[0].errors
    }
    for (const phone of ['06 ?? 00 00 13', 'à demander']) {
      expect(errors(phone)).toEqual([`Téléphone : « ${phone} » n’est pas un numéro complet.`])
      expect(errors(phone, true)).toEqual([])
    }
    expect(errors('06 00 00 00 13')).toEqual([])
  })

  it('donne la raison de chaque erreur', () => {
    const rows = analyze('Prénom;Nom;Genre;E-mail;Date de naissance\n;Leroy;F;anne@;31/02/1990\nAnne;Leroy;X;;\nLéa;Roux;F;;01/01/2030\n')
    expect(rows.map((r) => r.status)).toEqual(['error', 'error', 'error'])
    expect(rows[0].errors).toEqual(['Prénom manquant.', EMAIL_REFUSED, 'Date de naissance : cette date n’existe pas.'])
    expect(rows[1].errors).toEqual(['Genre non reconnu (F ou M).'])
    expect(rows[2].errors).toEqual(['Date de naissance : date dans le futur.'])
  })

  it('une valeur douteuse est refusée, sauf pour un export de l’application ; une valeur illisible l’est toujours', () => {
    const csv = 'Prénom;Nom;Genre;E-mail;Arrivé(e) le\nAnne;Leroy;F;anne@;01/01/2030\nMarc;Durand;M;;05/03/1850\nLéa;Roux;F;lea@;31/02/2030\n'
    const file = read(csv)
    const rows = (keepDoubtful: boolean) => analyzeImport(file, suggestMapping(file.headers), [], { today: TODAY, statuses, keepDoubtful })
    expect(rows(false).map((r) => r.errors)).toEqual([[EMAIL_REFUSED, 'Arrivé(e) le : date dans le futur.'], ['Arrivé(e) le : année antérieure à 1900.'], [EMAIL_REFUSED, 'Arrivé(e) le : cette date n’existe pas.']])
    expect(rows(true).map((r) => [r.status, r.data?.email, r.data?.joinedAt, r.errors])).toEqual([
      ['ready', 'anne@', '2030-01-01', []],
      ['ready', '', '1850-03-05', []],
      ['error', undefined, undefined, ['Arrivé(e) le : cette date n’existe pas.']],
    ])
    expect(rows(true).every((r) => r.doubtful)).toBe(true)
  })

  it('garde l’e-mail comme il est écrit, et l’apostrophe d’un texte précédé d’une espace', () => {
    const [row] = analyze('Prénom;Nom;Genre;E-mail;Ville\nAnne;Leroy;F;Anne@Exemple.fr;" \'=x"\n')
    expect(row.data).toMatchObject({ email: 'Anne@Exemple.fr', city: "'=x" })
  })

  it('laisse le genre vide quand il manque, ou prend celui par défaut', () => {
    const [row] = analyze('Prénom;Nom\nAnne;Leroy\n')
    expect(row).toMatchObject({ status: 'ready', errors: [] })
    expect(row.data!.gender).toBeUndefined()
    expect(analyze('Prénom;Nom\nAnne;Leroy\n', [], 'F')[0]).toMatchObject({ status: 'ready', data: { gender: 'F', status: 'visiteur', joinedAt: TODAY } })
  })

  it('ne confond pas deux noms différents écrits dans un autre alphabet', () => {
    const rows = [['سارة', 'حداد'], ['伟', '王'], ['伟', '王']]
    const r = analyzeImport({ rows, lines: [2, 3, 4] }, { firstName: 0, lastName: 1 }, [], { today: TODAY, statuses, defaultGender: 'F' })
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

  it('limite un import à 1 000 lignes, et dit comment découper le fichier', () => {
    const csv = (n: number) => 'Prénom;Nom\n' + 'Anne;Leroy\n'.repeat(n)
    expect(read(csv(MAX_ROWS)).rows).toHaveLength(MAX_ROWS)
    expect(() => read(csv(MAX_ROWS + 1))).toThrow('1\u00a0001 lignes : 1\u00a0000 au maximum par import. Découpez-le en 2 fichiers')
    expect(() => read(csv(2 * MAX_ROWS + 1))).toThrow('en 3 fichiers de 1\u00a0000 lignes au plus, en recopiant la ligne de titres')
  })
})

const FIELDS: CustomField[] = [
  { id: 'metier', name: 'Métier', type: 'text', options: [] },
  { id: 'charte', name: 'Charte signée le', type: 'date', options: [] },
  { id: 'permis', name: '+ Permis', type: 'boolean', options: [] },
  { id: 'taille', name: 'Taille', type: 'choice', options: [{ id: 'o1', name: 'Été' }, { id: 'o2', name: 'A+' }, { id: 'o3', name: 'A-' }] },
  { id: 'langues', name: 'Langues', type: 'choices', options: [{ id: 'l1', name: 'Français' }, { id: 'l2', name: 'Anglais, oral' }, { id: 'l3', name: 'Créole' }] },
]

describe('champs personnalisés', () => {
  const custom = importTargets(FIELDS)
  const analyzeCustom = (csv: string) => {
    const file = read(csv)
    return analyzeImport(file, suggestMapping(file.headers, custom), [], { today: TODAY, statuses, defaultGender: 'F', custom })
  }
  const row = (titles: string, cells: string) => analyzeCustom(`Prénom;Nom;${titles}\nAnne;Leroy;${cells}\n`)[0]
  const values = (titles: string, cells: string) => row(titles, cells).custom?.map((c) => [c.fieldId, toCustomValue(c.stored)])

  it('reconnaît la colonne par le nom du champ, avant les synonymes, et garde la ponctuation', () => {
    expect(suggestMapping(['Prénom', 'Nom', 'METIER', '+ permis', 'permis'], custom)).toEqual({ firstName: 0, lastName: 1, 'custom:metier': 2, 'custom:permis': 3 })
    const comments = importTargets([{ id: 'c', name: 'Commentaires', type: 'text', options: [] }])
    expect(suggestMapping(['Notes', 'Commentaires'], comments)).toEqual({ notes: 0, 'custom:c': 1 })
  })

  it('lit chaque type ; une cellule vide n’est pas une valeur', () => {
    expect(values('Métier;Charte signée le;+ Permis;Taille', 'Graphiste;06/09/2026;Non;ete')).toEqual([['metier', 'Graphiste'], ['charte', '2026-09-06'], ['permis', false], ['taille', 'o1']])
    expect(values('Charte signée le;+ Permis;Taille', '2030-01-02;VRAI;A-')).toEqual([['charte', '2030-01-02'], ['permis', true], ['taille', 'o3']])
    expect(values('Métier;Charte signée le;+ Permis;Taille', ' ;;;')).toEqual([])

  })

  it('plusieurs choix dans une cellule : virgule, point-virgule ou barre ; un choix écrit deux fois compte une fois', () => {
    expect(values('Langues', 'creole, Français')).toEqual([['langues', ['l1', 'l3']]])
    expect(values('Langues', '"Créole; français | CRÉOLE"')).toEqual([['langues', ['l1', 'l3']]])
    expect(values('Langues', '"""Anglais, oral"""')).toEqual([['langues', ['l2']]])
    expect(values('Langues', '","')).toEqual([])
  })

  it.each([
    ['Métier', 'x'.repeat(201), 'Métier : 200 caractères au maximum.'],
    ['Métier', '"a\nb"', 'Métier : texte sur une ligne attendu.'],
    ['Charte signée le', '30/02/2026', 'Charte signée le : cette date n’existe pas.'],
    ['Charte signée le', '01/01/2101', 'Charte signée le : date invalide.'],
    ['+ Permis', 'peut-être', '+ Permis : oui ou non attendu.'],
    ['Taille', 'A', 'Taille : ce choix ne figure pas dans la liste du champ.'],
    ['Langues', 'Français, Latin', 'Langues : « Latin » ne figure pas dans la liste du champ.'],
    ['Langues', 'Latin, Grec', 'Langues : « Latin », « Grec » ne figurent pas dans la liste du champ.'],
  ])('%s : valeur refusée, avec la raison', (title, cell, reason) => {
    expect(row(title, cell)).toMatchObject({ status: 'error', errors: [reason] })
  })

  it('refuse une colonne associée deux fois, ou un champ inconnu', () => {
    const names = { firstName: 0, lastName: 1 }
    expect(mappingErrors({ ...names, 'custom:metier': 1 }, 3, custom)).toEqual(['La même colonne est associée à « Nom » et à « Métier ».'])
    expect(mappingErrors({ ...names, 'custom:x': 2 }, 3, custom)).toEqual(['Champ inconnu : custom:x.'])
    expect(mappingErrors({ ...names, 'custom:metier': 2 }, 3, custom)).toEqual([])
  })

  it('aller-retour : l’export réimporté redonne les mêmes valeurs, titres et textes neutralisés compris', () => {
    const texts = ['=1+1', "'=1+1", '@cmd', '-2', 'Éléonore ; « çà »', 'dit "oui"', "l'été", "'"]
    const people = texts.map((_, i): Person => ({ id: `p${i}`, firstName: `P${i}`, lastName: 'Test', gender: 'F', email: '', phone: '', address: '', city: '', status: 'membre', tags: [], joinedAt: '2020-01-02' }))
    const all = people.flatMap(({ id: personId }, i): PersonCustomValue[] => [
      { personId, fieldId: 'metier', value: texts[i] },
      { personId, fieldId: 'charte', value: '2031-12-01' },
      { personId, fieldId: 'permis', value: i % 2 === 0 },
      { personId, fieldId: 'taille', value: `o${(i % 3) + 1}` },
      { personId, fieldId: 'langues', value: [['l1'], ['l1', 'l2', 'l3'], ['l2']][i % 3] },
    ])
    const rows = analyzeCustom(peopleCsv(people, statuses, customColumns({ fields: FIELDS, values: all })))
    expect(rows.flatMap((r, i) => r.custom!.map((c) => ({ personId: `p${i}`, fieldId: c.fieldId, value: toCustomValue(c.stored) })))).toEqual(all)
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
        tags: ['Louange', 'Accueil', 'Équipe son, lumière', 'dit "Zo"', '"cité" ; | fin'],
        joinedAt: '2015-09-13',
        notes: 'Ligne 1\nLigne 2',
      },
      { id: 'p2', firstName: '=Bob', lastName: '@Malin', gender: 'M', email: '', phone: '-12', address: '', city: '', status: 'visiteur', tags: [], joinedAt: '2020-01-02' },
    ]
    const csv = peopleCsv(people, statuses, { headers: ['Portable', 'Métier'], cellsOf: (id) => (id === 'p1' ? ['06 99 99 99 99', '=1+1'] : ['', '']) })
    expect(csv).toContain('"\'=1+1"')
    expect(csv).toContain('"\'+33 6 12 34 56 78"')
    const rows = analyze(csv)
    expect(rows.map((r) => r.status)).toEqual(['ready', 'ready'])
    expect(rows.map((r) => r.data)).toEqual(people.map(({ id: _id, notes, ...p }) => ({ ...p, ...(notes && { notes }) })))
  })
})

describe('foyers', () => {
  it('lit le nom et le rôle ; sans rôle, enfant avant 18 ans', () => {
    const minor = `${Number(TODAY.slice(0, 4)) - 10}-01-01`
    const rows = analyze(`Prénom;Nom;Nom du foyer;Rôle dans le foyer;Date de naissance\nAnne;Leroy;Famille Leroy;;\nZoé;Leroy;famille leroy;;${minor}\nMarc;Leroy;Famille Leroy;Enfant;\nLéa;Roux;;Adulte;\nPaul;Roux;Roux;cousin;\n`)
    expect(rows.map((r) => r.household)).toEqual([{ name: 'Famille Leroy', role: 'adulte' }, { name: 'famille leroy', role: 'enfant' }, { name: 'Famille Leroy', role: 'enfant' }, undefined, undefined])
    expect(rows[3].warnings).toEqual(['Rôle dans le foyer ignoré : le nom du foyer est vide.'])
    expect(rows[4].errors).toEqual(['Rôle dans le foyer non reconnu (Adulte ou Enfant).'])
  })
})

describe('écriture', () => {
  function service(existing: ExistingPerson[] = []) {
    const createMany = vi.fn(async ({ data }: { data: { id: string }[] }) => ({ count: data.length }))
    const createValues = vi.fn(async ({ data }: { data: unknown[] }) => ({ count: data.length }))
    const tx = {
      person: { findMany: vi.fn(async () => existing), createMany },
      customField: { findMany: async () => FIELDS },
      membershipStatus: { findMany: async () => statuses },
      customValue: { createMany: createValues },
      $queryRaw: async () => [],
      $executeRaw: vi.fn(async () => 1),
    }
    const prisma = { ...tx, $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)) }
    return { svc: new PeopleImportService(prisma as unknown as PrismaService), createMany, createValues, prisma }
  }
  const mapping = { firstName: 0, lastName: 1, gender: 2, email: 3 }

  it('crée tout en une seule écriture dans une transaction, doublons ignorés par défaut', async () => {
    const { svc, createMany, prisma } = service([{ id: 'p1', firstName: 'Anne', lastName: 'Leroy', email: '' }])
    const result = await svc.import(ADMIN, { file: b64('Prénom;Nom;Genre;E-mail\nAnne;Leroy;F;\nMarc;Durand;M;marc@exemple.fr\n'), mapping })
    expect(result).toEqual({ created: 1, skippedDuplicates: 1 })
    expect(prisma.$transaction).toHaveBeenCalledTimes(1)
    expect(createMany).toHaveBeenCalledTimes(1)
    expect(createMany.mock.calls[0][0].data).toMatchObject([{ firstName: 'Marc', lastName: 'Durand', email: 'marc@exemple.fr' }])
  })

  it('crée un doublon seulement s’il est coché, sans toucher la fiche existante', async () => {
    const { svc, createMany } = service([{ id: 'p1', firstName: 'Anne', lastName: 'Leroy', email: '' }])
    expect(await svc.import(ADMIN, { file: b64('Prénom;Nom;Genre;E-mail\nAnne;Leroy;F;\n'), mapping, includeDuplicates: [2] })).toEqual({ created: 1, skippedDuplicates: 0 })
    expect(createMany.mock.calls[0][0].data[0].id).not.toBe('p1')
  })

  it('enregistre les champs personnalisés des seules fiches créées', async () => {
    const { svc, createMany, createValues } = service([{ id: 'p1', firstName: 'Anne', lastName: 'Leroy', email: '' }])
    await svc.import(ADMIN, { file: b64('Prénom;Nom;Genre;Métier\nAnne;Leroy;F;Notaire\nMarc;Durand;M;Graphiste\n'), mapping: { firstName: 0, lastName: 1, gender: 2, 'custom:metier': 3 } })
    const { id } = createMany.mock.calls[0][0].data[0]
    expect(createValues.mock.calls[0][0].data).toEqual([{ personId: id, fieldId: 'metier', text: 'Graphiste', date: null, flag: null, optionId: null }])
  })

  it('champ supprimé depuis l’aperçu : tout est refusé, avec la raison', async () => {
    const { svc, createMany } = service()
    const request = { file: b64('Prénom;Nom;Genre;E-mail\nAnne;Leroy;F;\n'), mapping: { ...mapping, 'custom:parti': 3, email: null } }
    await expect(svc.import(ADMIN, request)).rejects.toThrow(ConflictException)
    await expect(svc.preview(request)).rejects.toThrow('n’existe plus')
    expect(createMany).not.toHaveBeenCalled()
    expect((await svc.preview({ ...request, mapping: { ...mapping, 'custom:parti': null } })).counts.ready).toBe(1)
  })

  it('ne crée rien si une seule ligne est en erreur', async () => {
    const { svc, createMany } = service()
    const file = b64('Prénom;Nom;Genre;E-mail\nAnne;Leroy;F;\nMarc;;M;\nLéa;Roux;F;\n')
    await expect(svc.import(ADMIN, { file, mapping })).rejects.toThrow('1 ligne en erreur (ligne 3) : aucune fiche n’a été créée.')
    expect(createMany).not.toHaveBeenCalled()
  })

  it('refuse une correspondance incomplète ou incohérente', async () => {
    const { svc } = service()
    await expect(svc.import(ADMIN, { file: b64('A;B\n1;2\n'), mapping: { firstName: 0 } })).rejects.toThrow('Associez une colonne au nom.')
    await expect(svc.import(ADMIN, { file: b64('A;B\n1;2\n'), mapping: { firstName: 0, lastName: 0 } })).rejects.toThrow('La même colonne')
    await expect(svc.import(ADMIN, { file: b64('A;B\n1;2\n'), mapping: { firstName: 0, lastName: 5 } })).rejects.toThrow(BadRequestException)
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
