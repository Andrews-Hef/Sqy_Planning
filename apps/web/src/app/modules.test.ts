import { describe, expect, it } from 'vitest'
import { MODULES, SETTINGS } from './modules'

const all = [...MODULES, SETTINGS]

/** WCAG contrast of white on a colour. */
function onWhite(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05)
}

describe('category colours', () => {
  it('gives each category its own colour', () => {
    expect(new Set(all.map((m) => m.color)).size).toBe(all.length)
  })

  // Above 4.5: the gradients start from a lighter shade, and links are read on a tinted background.
  it.each(all.map((m) => [m.label, m.color]))('keeps white readable on %s', (_, color) => {
    expect(onWhite(color)).toBeGreaterThan(6.5)
  })
})
