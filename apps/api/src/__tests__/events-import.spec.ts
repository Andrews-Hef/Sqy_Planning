import { describe, expect, it } from 'vitest'
import { DEFAULT_CHOICES } from '../common/defaults'
import { analyzeEvents, eventColumns, eventNotices, eventTemplate, parseDuration, parseTime } from '../calendar/event-import'
import { decodeCsv, parseCsv } from '../people/csv'

const { eventCategories } = DEFAULT_CHOICES
const NOW = new Date('2027-01-02T12:00:00Z')

const read = (text: string) => {
  const { rows: [headers, ...rows], lines } = parseCsv(text)
  return { headers, rows, lines: lines.slice(1) }
}
/** Rows under the usual titles. */
const analyze = (...lines: string[]) => analyzeEvents(read(['Titre;Date;Heure de début;Heure de fin;Durée;Lieu;Catégorie;Description', ...lines].join('\n')), [], eventCategories, NOW)

describe('import d’événements', () => {
  it('lit une ligne complète, à l’heure de l’église, en hiver comme en été', () => {
    const [winter, summer] = analyze('Soirée louange;16/01/2027;19h30;21:00;;Grande salle;Prière;"Apporter\nun plat"', 'Camp;2027-07-10;9:00;;8h;;jeunesse;')
    expect(winter).toMatchObject({
      line: 2, status: 'ready', errors: [], warnings: [],
      data: { title: 'Soirée louange', start: new Date('2027-01-16T18:30:00Z'), durationMin: 90, location: 'Grande salle', category: 'priere', description: 'Apporter\nun plat' },
    })
    expect(summer).toMatchObject({ line: 4, status: 'ready', data: { start: new Date('2027-07-10T07:00:00Z'), durationMin: 480, category: 'jeunes', location: '', description: null } })
  })

  it('reconnaît toutes les colonnes de son modèle', () => {
    const { headers } = read(`${decodeCsv(Buffer.from(eventTemplate())).text}x`)
    expect(eventColumns({ headers })).toEqual({ title: 0, date: 1, start: 2, end: 3, location: 4, category: 5, description: 6 })
  })

  it('colonne obligatoire absente ou en double : refusé en la nommant ; colonne inconnue remplie : signalée', () => {
    expect(() => eventColumns({ headers: ['Titre', 'Lieu'] })).toThrow('Colonnes introuvables : « Date », « Heure de début »')
    expect(() => eventColumns({ headers: ['Nom', 'Intitulé', 'Date', 'Heure'] })).toThrow('Plusieurs colonnes possibles pour « Titre » : « Nom », « Intitulé »')
    expect(eventColumns({ headers: ['Titre', 'Nom', 'Date', 'Heure'] })).toEqual({ title: 0, date: 2, start: 3 })
    expect(eventNotices(read('Titre;Date;Heure;Orateur;Vide\nA;16/01/2027;19:00;Paul;'))).toEqual(['Non importé : « Orateur ».'])
  })

  it('refuse ce qui manque ou ne se lit pas, sans rien deviner', () => {
    const errors = (line: string) => analyze(line)[0].errors.join(' ')
    expect(errors(';31/02/2027;25:00;;;;Concert;')).toBe('Titre manquant. Catégorie non reconnue. Choix possibles : « Culte », « Jeunes », « Prière », « Formation », « Vie communautaire ». Date : cette date n’existe pas. Heure de début : « 25:00 » non reconnu (19:30 ou 19h30 attendu).')
    expect(errors('A;;;;;;;')).toBe('Date : à remplir. Heure de début manquante.')
    expect(errors('A;16/01/0027;19:00;;;;;')).toBe('Date : année impossible.')
    expect(errors('A;16/01/2027;19:00;19:00;;;;')).toContain('la même que l’heure de début')
    expect(errors('A;16/01/2027;19:00;20:00;2h;;;')).toContain('ne disent pas la même chose')
    expect(errors('A;16/01/2027;19:00;;2;;;')).toContain('Durée : « 2 » non reconnue')
    expect(errors('A;16/01/2027;19:00;;3000;;;')).toContain('24 heures au plus')
    expect(errors(`${'x'.repeat(121)};16/01/2027;19:00;;60;;;`)).toBe('Titre : 120 caractères au maximum.')
  })

  it('signale ce qui est à vérifier, sans bloquer', () => {
    const rows = analyze('Veillée;16/01/2027;22:00;1h;;;;', 'Sans fin;16/01/2027;19:00;;;;;', 'Passé;01/01/2027;10:00;11:00;;;;', 'Loin;16/01/2037;10:00;11:00;;;;')
    expect(rows.map((r) => r.status)).toEqual(['ready', 'ready', 'ready', 'ready'])
    expect(rows[0].data!.durationMin).toBe(180)
    expect(rows[1].data).toMatchObject({ durationMin: 90, category: 'communaute' })
    expect(rows.map((r) => r.warnings)).toEqual([['Finit le lendemain à 01:00.'], ['Ni heure de fin ni durée : 1 h 30 par défaut.'], ['Cette date est déjà passée.'], ['Dans plus de deux ans : vérifiez l’année.']])
  })

  it('une nuit de changement d’heure garde les heures écrites', () => {
    expect(analyze('Veillée;27/03/2027;22:00;06:00;;;;')[0].data!.durationMin).toBe(7 * 60)
    expect(analyze('Veillée;30/10/2027;22:00;06:00;;;;')[0].data!.durationMin).toBe(9 * 60)
  })

  it('repère les doublons, avec l’agenda et dans le fichier ; un autre jour n’en est pas un', () => {
    const file = read('Titre;Date;Heure\nPrière;16/01/2027;19:00\nÉTUDE;17/01/2027;19:00\nEtude;17/01/2027;19h\nPrière;17/01/2027;19:00')
    const rows = analyzeEvents(file, [{ title: 'priere', start: new Date('2027-01-16T18:00:00Z') }], eventCategories, NOW)
    expect(rows.map((r) => [r.status, r.duplicateOf])).toEqual([['duplicate', { line: undefined }], ['ready', undefined], ['duplicate', { line: 3 }], ['ready', undefined]])
  })

  it('heures, durées et catégories', () => {
    expect(['9:05', '19h', '19 h 30', '19:30:00', '24:00', '19', '19:3', '19h3', '7pm'].map(parseTime)).toEqual(['09:05', '19:00', '19:30', '19:30', null, null, null, null, null])
    expect(['90', '5 min', '1h30', '1:30', '24h', '2', 'longtemps'].map(parseDuration)).toEqual([90, 5, 90, 90, 1440, null, null])
    const categoryOf = (cell: string) => analyze(`Titre;16/01/2027;19:00;;;;${cell};`)[0]
    expect(['Vie communautaire', 'CULTE', 'priere', ''].map((c) => categoryOf(c).data?.category)).toEqual(['communaute', 'culte', 'priere', 'communaute'])
    expect(categoryOf('Concert').errors).toEqual(['Catégorie non reconnue. Choix possibles : « Culte », « Jeunes », « Prière », « Formation », « Vie communautaire ».'])
  })
})
