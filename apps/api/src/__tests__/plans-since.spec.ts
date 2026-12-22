import type { AuthUser } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { plansSince, plansWhere } from '../services/rules'

describe('célébrations de /bootstrap pour un admin', () => {
  it('commencent le premier jour du mois dernier, à l’heure de l’église', () => {
    expect(plansSince(new Date('2026-12-22T10:00:00Z'))).toBe('2026-11-01')
    expect(plansSince(new Date('2027-01-31T10:00:00Z'))).toBe('2026-12-01')
    expect(plansSince(new Date('2027-03-31T10:00:00Z'))).toBe('2027-02-01')
    // Already the 1st of January at the church.
    expect(plansSince(new Date('2026-12-31T23:30:00Z'))).toBe('2026-12-01')
  })

  it('celles où il est affecté s’y ajoutent', () => {
    const admin = { role: 'admin', personId: 'moi' } as AuthUser
    expect(plansWhere(admin, new Date('2026-08-10T10:00:00Z'))).toEqual({ OR: [{ date: { gte: new Date('2026-06-30T22:00:00Z') } }, { assignments: { some: { personId: 'moi' } } }] })
  })
})
