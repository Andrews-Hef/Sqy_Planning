import { ForbiddenException } from '@nestjs/common'
import type { AuthUser, Permission } from '@rassemble/shared'
import { describe, expect, it, vi } from 'vitest'
import type { Assignment, PlanItem } from '../generated/prisma/client'
import { toHistoricalPlanFor } from '../common/mappers'
import type { PrismaService } from '../prisma/prisma.service'
import type { OpenPositionsService } from '../services/open-positions.controller'
import { PlansService } from '../services/plans.controller'
import { SetupService } from '../services/setup.controller'
import { pastPlansWhere, plansWhere, songsWhere } from '../services/rules'

const member = (...permissions: Permission[]): AuthUser => ({ id: 'm', email: 'm@example.fr', role: 'member', personId: 'p', permissions })
const now = new Date('2027-01-15T10:00:00Z')
const item = (id: string, kind: PlanItem['kind']): PlanItem => ({
  id, kind, title: 'Titre', durationMin: 5, planId: 'plan', position: 0,
  personId: 'someone', description: 'Information personnelle',
  songId: kind === 'song' ? 'chant' : null, songKey: null, arrangementId: null,
  posture: 'standing', role: 'Chantres', leadName: 'Un invité', needs: ['headsetMic'], technicalNotes: 'Allergique au bruit', media: [{ label: 'Vidéo' }],
})
const assignment = (personId: string): Assignment => ({
  id: 'assignment-' + personId, planId: 'plan', personId, teamId: 'team', position: 'Chant', status: 'declined',
})
const old = {
  id: 'plan', date: new Date('2027-01-01T10:00:00Z'), title: 'Culte', series: null, serviceTypeId: 'culte',
  liveItemId: null, liveStartedAt: null, liveItemStartedAt: null, liveEndedAt: null, liveLeftStartedAt: null,
  items: [item('song', 'song'), item('item', 'item')],
  assignments: [assignment('someone')],
}

describe('lecture des cultes par délégation', () => {
  it('limite les anciens plans des responsables à ce dont ils ont besoin', () => {
    const song = toHistoricalPlanFor(member('songs'), now)(old)
    expect(song.items).toMatchObject([{ id: 'song', songId: 'chant' }])
    expect(song.items[0].personId).toBeUndefined()
    expect(song.items[0].description).toBeUndefined()
    for (const field of ['role', 'leadName', 'needs', 'technicalNotes', 'media'] as const) expect(song.items[0][field]).toBeUndefined()
    expect(song.assignments).toEqual([])
    for (const permission of ['teams', 'attendance'] as const) {
      expect(toHistoricalPlanFor(member(permission), now)(old)).toMatchObject({ items: [], assignments: [], totalDurationMin: 10 })
    }
    const planning = toHistoricalPlanFor(member('planning'), now)(old)
    expect(planning.items).toHaveLength(2)
    expect(planning.assignments).toHaveLength(1)
  })

  it('conserve la visibilité normale de ses plans et des cultes récents', () => {
    const convert = toHistoricalPlanFor(member('songs'), now)
    expect(convert({ ...old, date: now })).toMatchObject({ items: expect.any(Array), assignments: [] })
    expect(convert({ ...old, date: now }).items).toHaveLength(2)
    const own = convert({ ...old, assignments: [assignment('someone'), assignment('p')] })
    expect(own.items).toHaveLength(2)
    expect(own.assignments.map((a) => a.personId)).toEqual(['p'])
  })

  it('n’étend la lecture de la bibliothèque et des plans qu’aux permissions concernées', () => {
    expect(songsWhere(member('songs'), [])).toEqual({})
    expect(songsWhere(member('planning'), [])).toEqual({})
    expect(songsWhere(member('teams'), [])).not.toEqual({})
    expect(plansWhere(member('songs'), [], now)).toEqual(plansWhere(member(), [], now))
    expect(plansWhere(member('planning'), [], now)).not.toEqual(plansWhere(member(), [], now))
    for (const permission of ['planning', 'songs', 'teams', 'attendance'] as const) expect(pastPlansWhere(member(permission, 'events'))).toEqual({})
    expect(pastPlansWhere(member('events'))).toEqual({ assignments: { some: { personId: 'p' } } })
  })
})

describe('suppression d’une équipe ou d’un plan', () => {
  const mockDb = (linked: boolean) => {
    const del = vi.fn(async () => ({}))
    const count = vi.fn(async () => Number(linked))
    const tx = {
      $queryRaw: vi.fn(async () => [{ id: 'existe' }]),
      assignment: { count }, openPosition: { count }, headcount: { count }, checkIn: { count },
      team: { delete: del }, plan: { delete: del },
    }
    const db = { $transaction: async (run: (t: typeof tx) => unknown) => run(tx) } as unknown as PrismaService
    return { db, del }
  }

  it('un responsable des équipes ne peut supprimer des affectations sans le droit Planning', async () => {
    const { db, del } = mockDb(true)
    const service = new SetupService(db)
    await expect(service.removeTeam(member('teams'), 'team', { confirmedLoss: 2 })).rejects.toThrow(ForbiddenException)
    expect(del).not.toHaveBeenCalled()
    await service.removeTeam(member('teams', 'planning'), 'team', { confirmedLoss: 2 })
    expect(del).toHaveBeenCalledOnce()
  })

  it('un responsable du planning ne peut supprimer un plan portant des présences', async () => {
    const { db, del } = mockDb(true)
    const service = new PlansService(db, {} as OpenPositionsService)
    await expect(service.remove(member('planning'), 'plan')).rejects.toThrow(ForbiddenException)
    expect(del).not.toHaveBeenCalled()
    await service.remove(member('planning', 'attendance'), 'plan')
    expect(del).toHaveBeenCalledOnce()
  })

  it('les suppressions sans données liées restent possibles avec le seul droit métier', async () => {
    const { db, del } = mockDb(false)
    await new SetupService(db).removeTeam(member('teams'), 'team', {})
    await new PlansService(db, {} as OpenPositionsService).remove(member('planning'), 'plan')
    expect(del).toHaveBeenCalledTimes(2)
  })
})
