import { formatChord, parseChord, transposeChord, type Chord, type Key, type Notation } from './chords'
import { parseHeading } from './songText'

/**
 * Finding the chords in a free-text chart. A chord is only recognised in two places:
 * - on a line made of nothing but chords and bar marks, after an optional section name ("Intro : Sol | Do");
 * - between brackets: "[Sol]Dans la nuit".
 * Any other line is lyrics and never changes, so "La", "Do" or "Si" in a sentence stay words.
 */
interface Piece {
  text: string
  chord?: Chord
}

interface Line {
  pieces: Piece[]
  /** Chords above the words: their columns must be kept. */
  aligned: boolean
}

/** Bars, beats and repeats allowed between chords: "|", "||:", "/", "%", "-", "x2", "(bis)", "N.C.". */
const MARK = /^(?:[|:/%.–—-]+|\(?(?:x\d{1,2}|\d{1,2}x|bis|ter)\)?|N\.?C\.?)$/i
/** Spaces and bars, and a dash between two chords ("Sol-Ré"). */
const SEPARATOR = /(\s+|\|+|[-–—](?=[A-Z]))/
/** "La La La" sung on one line: the only chord name commonly repeated as a word. */
const SUNG_LA = /^La(?: La)+$/

/** The pieces of a text made only of chords and marks, with at least one chord; null otherwise. */
function readChords(text: string): Piece[] | null {
  const pieces: Piece[] = []
  for (const part of text.split(SEPARATOR)) {
    if (!part) continue
    const chord = parseChord(part)
    if (chord) pieces.push({ text: part, chord })
    else if (!part.trim() || MARK.test(part)) pieces.push({ text: part })
    else {
      // "(Sol Ré)": brackets around optional chords.
      const [, open, inside, close] = /^(\(?)(.*?)(\)?)$/.exec(part)!
      const inner = parseChord(inside)
      if (!inner) return null
      pieces.push({ text: open }, { text: inside, chord: inner }, { text: close })
    }
  }
  return pieces.some((p) => p.chord) ? pieces : null
}

function readLine(line: string): Line {
  const labelled = /^([^:]+:)(\s.*)$/.exec(line)
  const label = labelled && parseHeading(labelled[1]) ? labelled[1] : ''
  const rest = line.slice(label.length)
  const chords = SUNG_LA.test(rest.trim()) ? null : readChords(rest)
  if (chords) return { pieces: [{ text: label }, ...chords], aligned: true }

  // Odd parts are what the brackets contain.
  const pieces = line.split(/\[([^[\]]+)\]/).flatMap((part, i): Piece[] => {
    if (i % 2 === 0) return [{ text: part }]
    const inside = readChords(part)
    return inside ? [{ text: '[' }, ...inside, { text: ']' }] : [{ text: `[${part}]` }]
  })
  return { pieces, aligned: false }
}

const readChart = (chart: string) => chart.normalize('NFC').replace(/\r\n?/g, '\n').split('\n').map(readLine)

/** Notation of the first chord, if there is one. */
export const chartNotation = (chart: string): Notation | undefined => readChart(chart).flatMap((l) => l.pieces).find((p) => p.chord)?.chord?.notation

export interface ChartOptions {
  /** Move the chords from one key to another; without both, they keep their pitch. */
  from?: Key | null
  to?: Key | null
  /** Write every chord in this notation; by default each keeps its own. */
  notation?: Notation
}

export interface ChartPart {
  text: string
  isChord: boolean
}

/** The chart line by line, ready to display, with its chords transposed. */
export function renderChart(chart: string, { from, to, notation }: ChartOptions = {}): ChartPart[][] {
  const move = from && to && from.tonic !== to.tonic ? (c: Chord) => transposeChord(c, from, to) : null
  return readChart(chart).map(({ pieces, aligned }) => {
    let column = 0
    let written = 0
    return pieces.map(({ text, chord }) => {
      let out = text
      if (chord && (move || notation)) out = formatChord(move ? move(chord) : chord, notation)
      // A longer or shorter chord takes from the spaces that follow, so the next one stays above its word.
      else if (aligned && /^ +$/.test(text)) out = ' '.repeat(Math.max(1, column + text.length - written))
      column += text.length
      written += out.length
      return { text: out, isChord: chord !== undefined }
    })
  })
}

export const transposeChart = (chart: string, options: ChartOptions) =>
  renderChart(chart, options)
    .map((line) => line.map((p) => p.text).join(''))
    .join('\n')
