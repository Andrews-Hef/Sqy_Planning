import { describe, expect, it } from 'vitest'
import { toCsv } from './csv'

describe('toCsv', () => {
  it('écrit comme l’API : points-virgules, guillemets doublés, fins de ligne Windows', () => {
    expect(toCsv([['=1+1', 'a"b'], ['x;y', '']])).toBe('"\'=1+1";"a""b"\r\n"x;y";""\r\n')
  })

  it.each(['=A1', '+33', '-2', '@cmd', '\t=A1', '\r=A1', "'=A1"])('neutralise une cellule lue comme une formule : %j', (value) => {
    expect(toCsv([[value]])).toBe(`"'${value}"\r\n`)
  })

  it('laisse les autres cellules intactes', () => {
    expect(toCsv([['Grâce - infinie', '2026-01-04']])).toBe('"Grâce - infinie";"2026-01-04"\r\n')
  })
})
