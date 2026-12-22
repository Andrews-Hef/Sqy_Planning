import { describe, expect, it } from 'vitest'
import { chartNotation, renderChart, type ChartOptions } from './chartText'
import { keyChoices, parseChord, parseKey, pitch } from './chords'

// Every chart and lyric below is invented for the tests.

const key = (text: string) => parseKey(text)!
/** The text of the chart as it is displayed. */
const transposeChart = (chart: string, options: ChartOptions) => renderChart(chart, options).map((line) => line.map((p) => p.text).join('')).join('\n')
const move = (chart: string, from: string, to: string) => transposeChart(chart, { from: key(from), to: key(to) })
const chordsOf = (chart: string) => renderChart(chart).flatMap((line) => line.filter((p) => p.isChord).map((p) => p.text))
/** What is heard: root, quality and bass, whatever the spelling. */
const harmony = (chart: string) =>
  chordsOf(chart).map((text) => {
    const c = parseChord(text)!
    return [pitch(c.root), c.quality, c.bass === undefined ? null : pitch(c.bass)]
  })

describe('paroles', () => {
  it.each([
    'La nuit est claire et La lumière vient',
    'Si tu viens, La paix viendra',
    'Je chante Do Ré Mi avec toi',
    'Do Ré Mi, chante avec moi',
    'Un Sol fertile, Si doux, La mer',
    'Si La paix vient',
    'La, la, la',
    'La la la',
    'La La La',
    'Si ?',
    'A new day, C’est beau',
    'Marie dit : La Si Do',
    'Solo La joie',
    '- La joie',
    'Mi-clos',
  ])('ne change jamais « %s »', (line) => {
    expect(chordsOf(line)).toEqual([])
    expect(move(line, 'Do', 'Ré')).toBe(line)
  })

  it('ne change que les accords entre crochets d’une ligne de paroles', () => {
    expect(move('[Sol]La nuit, [Do/Mi]Si douce, Do [Ré7]Ré', 'Sol', 'La')).toBe('[La]La nuit, [Ré/Fa#]Si douce, Do [Mi7]Ré')
    expect(move('[Refrain] La joie [2x] [La joie]', 'Sol', 'La')).toBe('[Refrain] La joie [2x] [La joie]')
  })
})

describe('lignes d’accords', () => {
  it('lit les barres, les reprises et le nom de la section', () => {
    expect(chordsOf('Intro : Sol | Do/Mi | Ré4 Ré ||')).toEqual(['Sol', 'Do/Mi', 'Ré4', 'Ré'])
    expect(chordsOf('Couplet 2 : Sol-Ré-Mim (x2)')).toEqual(['Sol', 'Ré', 'Mim'])
    expect(chordsOf('||: G / / / | (D/F# Em7) % :|| bis')).toEqual(['G', 'D/F#', 'Em7'])
    expect(chordsOf('[Sol] [Ré Mim]')).toEqual(['Sol', 'Ré', 'Mim'])
    expect(chordsOf('Refrain :')).toEqual([])
    expect(chordsOf('| x2 |')).toEqual([])
  })

  it('garde chaque accord au-dessus de son mot', () => {
    const chart = 'Sol      Do       Ré\nTa paix  demeure  ici\n'
    expect(move(chart, 'Sol', 'Mi♭')).toBe('Mi♭      La♭      Si♭\nTa paix  demeure  ici\n')
    expect(move('   Do Ré', 'Do', 'Ré♭')).toBe('   Ré♭ Mi♭')
    expect(move('Sol|Do|Ré', 'Sol', 'La')).toBe('La|Ré|Mi')
  })

  it('accepte les accents décomposés et les retours de ligne de Windows', () => {
    expect(move('Ré Sol\r\nLa joie'.normalize('NFD'), 'Ré', 'Mi')).toBe('Mi La\nLa joie')
  })
})

describe('notation', () => {
  it('se lit sur le premier accord', () => {
    expect(chartNotation('La joie\nG D')).toBe('en')
    expect(chartNotation('[Sol]La joie')).toBe('fr')
    expect(chartNotation('La joie vient')).toBeUndefined()
  })

  it('se change sans transposer, même sans tonalité connue', () => {
    expect(transposeChart('Mi♭ Fa#m/La\nLa joie', { notation: 'en' })).toBe('Eb  F#m/A\nLa joie')
    expect(transposeChart('[Bb]La joie', { notation: 'fr', from: null, to: null })).toBe('[Si♭]La joie')
  })
})

describe('transposition d’une grille', () => {
  const chart = 'Intro : Do | Sol/Si | Lam7 | Fa\n\nCouplet 1\nDo         Mi/Sol#\nLa nuit s’en va\n[Si♭]Do vient [Fasus4]Si tard'

  it('ne change rien sans tonalité d’arrivée ou vers la même', () => {
    expect(transposeChart(chart, { from: key('Do'), to: null })).toBe(chart)
    expect(move(chart, 'Do', 'Do')).toBe(chart)
  })

  it('aller puis retour redonne la même harmonie et les mêmes paroles', () => {
    const lyrics = (text: string) => renderChart(text).flatMap((l) => l.filter((p) => !p.isChord && p.text.trim()).map((p) => p.text))
    for (const to of keyChoices(key('Do'))) {
      const there = transposeChart(chart, { from: key('Do'), to })
      const back = transposeChart(there, { from: to, to: key('Do') })
      expect(harmony(back)).toEqual(harmony(chart))
      expect(lyrics(there)).toEqual(lyrics(chart))
      expect(harmony(chart)).toHaveLength(8)
    }
  })
})
