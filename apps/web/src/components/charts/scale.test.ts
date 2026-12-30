import { describe, expect, it } from 'vitest'
import { axisTicks, labelStep } from './scale'

describe('axisTicks', () => {
  it('va de zéro à une valeur ronde qui couvre le maximum', () => {
    expect(axisTicks(48)).toEqual([0, 20, 40, 60])
    expect(axisTicks(40)).toEqual([0, 10, 20, 30, 40])
    expect(axisTicks(2350)).toEqual([0, 1000, 2000, 3000])
  })

  it('reste en nombres entiers pour de petites valeurs, même sans donnée', () => {
    expect(axisTicks(3)).toEqual([0, 1, 2, 3])
    expect(axisTicks(1)).toEqual([0, 1])
    expect(axisTicks(0)).toEqual([0, 1])
  })
})

describe('labelStep', () => {
  it('n’écrit jamais plus d’étiquettes que la limite', () => {
    expect(labelStep(6, 6)).toBe(1)
    expect(labelStep(13, 6)).toBe(3)
    expect(Math.ceil(60 / labelStep(60, 6))).toBeLessThanOrEqual(6)
    expect(labelStep(0, 6)).toBe(1)
  })
})
