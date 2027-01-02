import type { Plan, PlanItem, Song } from '@rassemble/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildSongReport, defaultPeriod, songReportCsv } from './songReport'

const PARIS = 'Europe/Paris'
const YEAR = { from: '2026-01-01', to: '2026-12-31' }

const song = (id: string, ccli = '', extra: Partial<Song> = {}): Song => ({ id, title: id, author: 'Autrice', key: '', ccli, link: '', links: [], arrangements: [], ...extra })
let seq = 0
const item = (songId?: string, title = songId ?? '', kind: PlanItem['kind'] = 'song'): PlanItem => ({ id: `i${++seq}`, kind, title, durationMin: 4, songId })
const plan = (id: string, date: string, items: PlanItem[]): Plan => ({ id, serviceTypeId: 'culte', title: id, date, moment: 'morning', items, assignments: [] })

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-21T12:00:00Z'))
})
afterEach(() => vi.useRealTimers())

describe('defaultPeriod', () => {
  it('prend l’année en cours au fuseau de l’application', () => {
    expect(defaultPeriod(PARIS)).toEqual(YEAR)
    const newYearInParis = new Date('2026-12-31T23:30:00Z')
    expect(defaultPeriod(PARIS, newYearInParis).from).toBe('2027-01-01')
    expect(defaultPeriod('America/Cayenne', newYearInParis).from).toBe('2026-01-01')
  })
})

describe('buildSongReport', () => {
  it('compte un chant une fois par culte, même présent deux fois dans le déroulé', () => {
    const plans = [plan('b', '2026-02-01T09:00:00Z', [item('a')]), plan('a', '2026-01-04T09:00:00Z', [item('a'), item('a')])]
    expect(buildSongReport(plans, [song('a', '123')], YEAR, PARIS).withCcli).toEqual([
      {
        id: 'a',
        title: 'a',
        author: 'Autrice',
        ccli: '123',
        dates: [
          { planId: 'a', day: '2026-01-04', count: 2 },
          { planId: 'b', day: '2026-02-01', count: 1 },
        ],
      },
    ])
  })

  it('nomme un chant hors bibliothèque par son contenu quand la ligne porte le nom d’un moment', () => {
    const moment = (rest: Partial<PlanItem>) => ({ ...item(undefined, 'Chant de repentance'), role: 'Chantres', ...rest })
    const plans = [plan('p', '2026-01-04T09:00:00Z', [moment({ description: 'Recueil bleu 12\nDeux strophes' }), moment({})])]
    expect(buildSongReport(plans, [], YEAR, PARIS).unlinked.map((r) => r.title).sort()).toEqual(['Chant de repentance', 'Recueil bleu 12'])
  })

  it('ignore les cultes à venir, même dans la période', () => {
    const plans = [plan('demain', '2026-12-22T09:00:00Z', [item('a'), item(undefined, 'Libre')]), plan('en cours', '2026-12-21T11:00:00Z', [item('a')])]
    expect(buildSongReport(plans, [song('a')], YEAR, PARIS)).toEqual({ withCcli: [], withoutCcli: [], unlinked: [] })
  })

  it('inclut les deux bornes, au fuseau de l’application', () => {
    const plans = [
      plan('31 décembre à Paris', '2025-12-31T22:59:00Z', [item('a')]),
      plan('1er janvier à Paris', '2025-12-31T23:00:00Z', [item('a')]),
      plan('31 mars à Paris', '2026-03-31T21:59:00Z', [item('a')]),
      plan('1er avril à Paris', '2026-03-31T22:00:00Z', [item('a')]),
    ]
    const days = (timeZone: string) => buildSongReport(plans, [song('a')], { from: '2026-01-01', to: '2026-03-31' }, timeZone).withoutCcli[0].dates.map((d) => d.planId)
    expect(days(PARIS)).toEqual(['1er janvier à Paris', '31 mars à Paris'])
    expect(days('UTC')).toEqual(['31 mars à Paris', '1er avril à Paris'])
  })

  it('met à part les chants sans numéro CCLI et les éléments non reliés, sans en cacher', () => {
    const items = [item('a'), item('b'), item('supprimé', 'Ancien chant'), item(undefined, 'Chant libre'), item(undefined, ' chant LIBRE '), item(undefined, ''), item(undefined, 'Prière', 'item')]
    const report = buildSongReport([plan('p', '2026-01-04T09:00:00Z', items)], [song('a', '123'), song('b', '  ')], YEAR, PARIS)
    expect(report.withCcli.map((r) => r.id)).toEqual(['a'])
    expect(report.withoutCcli.map((r) => r.id)).toEqual(['b'])
    expect(report.unlinked.map((r) => [r.title, r.dates.length, r.dates[0].count])).toEqual([
      ['Ancien chant', 1, 1],
      ['Chant libre', 1, 2],
      ['Sans titre', 1, 1],
    ])
  })

  it('met les plus chantés d’abord, puis par titre, sans les chants jamais chantés', () => {
    const plans = [plan('p', '2026-01-04T09:00:00Z', [item('c'), item('b'), item('a')]), plan('q', '2026-01-11T09:00:00Z', [item('c')])]
    expect(buildSongReport(plans, [song('a'), song('b'), song('c'), song('d')], YEAR, PARIS).withoutCcli.map((r) => r.id)).toEqual(['c', 'a', 'b'])
  })
})

describe('songReportCsv', () => {
  const secret = {
    ...song('=Titre', '123', { arrangements: [{ id: 'x', name: 'Principal', key: 'Sol', link: '', chart: '[Sol]grille inventée' }] }),
    sections: [{ type: 'couplet', text: 'paroles inventées' }],
  }
  const plans = [plan('p', '2026-01-04T09:00:00Z', [item('=Titre'), item('=Titre'), item('b'), item(undefined, 'Libre')])]
  const csv = songReportCsv(buildSongReport(plans, [secret, song('b')], YEAR, PARIS))

  it('écrit chaque ligne avec sa remarque et neutralise les formules', () => {
    expect(csv.split('\r\n')).toEqual([
      '"Titre";"Auteur";"Numéro CCLI";"Nombre de cultes";"Dates";"Remarque"',
      '"\'=Titre";"Autrice";"123";"1";"04/01/2026 (2 fois dans le déroulé)";""',
      '"b";"Autrice";"";"1";"04/01/2026";"Sans numéro CCLI"',
      '"Libre";"";"";"1";"04/01/2026";"Non relié à la bibliothèque"',
      '',
    ])
  })

  it('ne contient ni paroles ni grille d’accords', () => {
    expect(csv).not.toMatch(/inventée/)
  })
})
