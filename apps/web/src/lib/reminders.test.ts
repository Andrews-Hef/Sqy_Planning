import { describe, expect, it } from 'vitest'
import { fromBase64url, sameKey } from './reminders'

describe('rappels sur un appareil', () => {
  it('lit la clé du site, et reconnaît un appareil inscrit avec une autre', () => {
    const key = fromBase64url('BPv_-A')
    expect([...key]).toEqual([4, 251, 255, 248])
    expect(sameKey(key.buffer, 'BPv_-A')).toBe(true)
    expect(sameKey(key.buffer, 'BPv_-Q')).toBe(false)
    expect(sameKey(null, 'BPv_-A')).toBe(false)
  })
})
