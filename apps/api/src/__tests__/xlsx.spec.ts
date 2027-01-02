import { describe, expect, it } from 'vitest'
import { eventColumns } from '../calendar/event-import'
import { MAX_ROWS, readFile } from '../people/import'
import { readNumberFormat, showNumber } from '../people/xlsx'
import { textRows, workbook, zip } from './xlsx-file'

const open = (bytes: Buffer) => readFile(bytes.toString('base64'))
const TITLES = '<row r="1"><c r="A1" t="inlineStr"><is><t>Prénom</t></is></c><c r="B1" t="inlineStr"><is><t>Nom</t></is></c></row>'

describe('fichier Excel', () => {
  it('lit les textes, les nombres et les dates comme le tableur les montre', () => {
    const file = open(
      workbook(
        [
          {
            name: 'Membres',
            rows: `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="inlineStr"><is><t>Naissance</t></is></c><c r="D1" t="inlineStr"><is><t>Téléphone</t></is></c><c r="E1" t="inlineStr"><is><t>Baptisé</t></is></c></row>
<row r="2"/>
<row r="4"><c r="A4" t="s"><v>2</v></c><c r="C4" s="1"><v>32936</v></c><c r="D4" s="2"><v>612345678</v></c><c r="E4" t="b"><v>1</v></c></row>
<row r="5"><c r="A5" t="str"><f>B5&amp;"!"</f><v>Noé !</v></c><c r="B5" s="1"/><c r="D5"><v>612345678</v></c><c r="E5" t="b"><v>0</v></c></row>`,
          },
        ],
        { formats: [14, '0#" "##" "##" "##" "##'], texts: ['<si><t>Prénom</t></si>', '<si><r><t>N</t></r><r><t xml:space="preserve">om </t></r><rPh sb="0" eb="1"><t>guide</t></rPh></si>', '<si><t>Élo &amp; Zoé_x000D_</t></si>'] },
      ),
    )
    expect(file).toEqual({
      sheet: 'Membres',
      notices: [],
      headers: ['Prénom', 'Nom', 'Naissance', 'Téléphone', 'Baptisé'],
      rows: [
        ['Élo & Zoé\r', '', '04/03/1990', '0612345678', 'Oui'],
        ['Noé !', '', '', '612345678', 'Non'],
      ],
      // The numbers are those of the sheet, blank rows included.
      lines: [4, 5],
    })
  })

  it.each([
    ['32936', 'dd/mm/yyyy', false, '04/03/1990'],
    ['31474', 'dd/mm/yyyy', true, '04/03/1990'],
    ['46391.8125', 'dd/mm/yyyy hh:mm', false, '04/01/2027 19:30'],
    ['46391', 'dd/mm/yyyy hh:mm', false, '04/01/2027'],
    ['46391.8125', '[$-40C]dddd d mmmm yyyy;@', false, '04/01/2027'],
    ['0.8125', 'h:mm', false, '19:30'],
    ['0.0625', '[h]:mm', false, '01:30'],
    ['1', '[h]:mm', false, '24:00'],
    ['0.10416666666666667', 'hh:mm:ss', false, '02:30'],
    ['59', 'dd/mm/yyyy', false, '28/02/1900'],
    ['61', 'dd/mm/yyyy', false, '01/03/1900'],
    ['60', 'dd/mm/yyyy', false, '60'],
    ['-3', 'dd/mm/yyyy', false, '-3'],
    ['1000', '00000', false, '01000'],
    ['612345678', '00\\ 00\\ 00\\ 00\\ 00', false, '0612345678'],
    ['33612345678', 'General', false, '33612345678'],
    ['3.3612345678E10', '', false, '33612345678'],
    ['0.30000000000000004', '0.00', false, '0.3'],
    ['12', '#,##0 "jours d\'hiver"', false, '12'],
    ['12', 'Standard', false, '12'],
  ])('%s au format « %s » (1904 : %s) devient %s', (value, format, from1904, shown) => {
    expect(showNumber(value, readNumberFormat(format), from1904)).toBe(shown)
  })

  it('lit la première feuille visible qui n’est pas vide, et nomme les autres', () => {
    const rows = textRows([['Prénom', 'Nom'], ['Anne', 'Leroy']])
    const file = open(workbook([{ name: 'Listes', rows, state: 'hidden' }, { name: 'Vide', rows: '' }, { name: 'Adultes', rows }, { name: 'Enfants & ados', rows }, { name: 'Vide 2', rows: '<row><c s="1"/></row>' }]))
    expect(file.sheet).toBe('Adultes')
    expect(file.notices).toEqual(['Seule la feuille « Adultes » est lue. Pour importer aussi « Enfants & ados », mettez chaque feuille dans son propre fichier.'])
  })

  it('passe le titre écrit au-dessus du tableau, et le dit', () => {
    const table = [['Prénom', 'Nom'], ...Array.from({ length: MAX_ROWS }, (_, i) => [`P${i}`, 'N'])]
    const file = open(workbook([{ name: 'A', rows: textRows([['Membres 2027'], [], ['', 'À jour en janvier'], ...table]) }]))
    expect(file.headers).toEqual(['Prénom', 'Nom'])
    expect(file.rows).toHaveLength(MAX_ROWS)
    expect(file.rows.at(-1)).toEqual([`P${MAX_ROWS - 1}`, 'N'])
    expect(file.lines[0]).toBe(5)
    expect(file.notices).toEqual(['Les titres des colonnes sont lus sur la ligne 4. Ignoré au-dessus : « Membres 2027 », « À jour en janvier ».'])
    // A single column: nothing says which row holds the titles.
    expect(open(workbook([{ name: 'A', rows: textRows([['Nom'], ['Leroy']]) }])).headers).toEqual(['Nom'])
  })

  it('sert aussi à l’import d’événements', () => {
    const file = open(workbook([{ name: 'A', rows: textRows([['Titre', 'Date', 'Heure de début'], ['Veillée', '04/01/2027', '19:30']]) }]))
    expect(Object.values(eventColumns(file)).filter((i) => i != null)).toEqual([0, 1, 2])
  })

  it('garde la limite de lignes, et la dit avec le vrai nombre', () => {
    const rows = (n: number) => workbook([{ name: 'A', rows: textRows([['Prénom', 'Nom'], ...Array.from({ length: n }, (_, i) => [`P${i}`, 'N'])]) }])
    expect(open(rows(MAX_ROWS)).rows).toHaveLength(MAX_ROWS)
    expect(() => open(rows(MAX_ROWS + 2))).toThrow('1\u00a0002 lignes')
  })

  const good = workbook([{ name: 'A', rows: TITLES }])
  it.each([
    ['ancien .xls ou mot de passe', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0]), 'sans mot de passe'],
    ['autre ZIP', zip({ 'content.xml': '<a/>' }), 'n’est pas un classeur Excel'],
    ['fichier coupé', good.subarray(0, good.length - 40), 'illisible ou abîmé'],
    ['octet changé', Buffer.from(good.map((b, i) => (i === 60 ? b ^ 255 : b))), 'illisible ou abîmé'],
    ['classeur vide', workbook([{ name: 'A', rows: '' }]), 'Le fichier est vide'],
    ['titres seuls', good, 'que la ligne de titres'],
    ['balise jamais fermée', workbook([{ name: 'A', rows: `${TITLES}<row r="` }]), 'illisible ou abîmé'],
    ['deux lignes du même numéro', workbook([{ name: 'A', rows: TITLES + TITLES }]), 'illisible ou abîmé'],
    ['entités déclarées', zip({ 'xl/workbook.xml': '<!DOCTYPE a [<!ENTITY b "c">]><workbook/>' }), 'illisible ou abîmé'],
    ['colonne très lointaine', workbook([{ name: 'A', rows: `${TITLES}<row r="2"><c r="XFD2"><v>1</v></c></row>` }]), 'trop de colonnes'],
    ['caractère nul', workbook([{ name: 'A', rows: `${TITLES}<row r="2"><c r="A2" t="str"><v>a_x0000_</v></c></row>` }]), 'caractères illisibles'],
  ])('refuse avec un message clair : %s', (_, bytes, message) => {
    expect(() => open(bytes)).toThrow(message)
  })

  it('s’arrête avant de remplir la mémoire', () => {
    const bomb = workbook([{ name: 'A', rows: TITLES + ' '.repeat(45 * 1024 * 1024) }])
    expect(bomb.length).toBeLessThan(1024 * 1024)
    expect(() => open(bomb)).toThrow('trop de données')
  })
})
