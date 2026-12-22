import type { Group, GroupJoinRequest } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { groupsToDiscover, leaveWarning, linkHost, pendingRequests, requestOf, withoutSettledRequests } from './groupUtils'

const group = (over: Partial<Group> = {}): Group => ({ id: 'g', name: 'Jardin', category: 'maison', description: '', schedule: '', location: '', access: 'request', memberIds: [], ...over })
const request = (id: string, over: Partial<GroupJoinRequest> = {}): GroupJoinRequest => ({ id, groupId: 'g', personId: id, message: '', status: 'pending', createdAt: '2026-12-21T10:00:00.000Z', ...over })
const ids = (list: { id: string }[]) => list.map((x) => x.id)

describe('groupUtils', () => {
  const requests = [request('paul'), request('lea', { status: 'rejected' }), request('autre', { groupId: 'g2' })]

  it('oublie les demandes des nouveaux membres, et toutes si le groupe devient confidentiel', () => {
    expect(ids(withoutSettledRequests(requests, group({ memberIds: ['paul'] })))).toEqual(['lea', 'autre'])
    expect(ids(withoutSettledRequests(requests, group({ access: 'confidential' })))).toEqual(['autre'])
    expect(withoutSettledRequests(requests, group())).toEqual(requests)
  })

  it('montre le vrai site d’un lien', () => {
    expect(linkHost('https://www.exemple.fr/exemple.org?a=1')).toBe('www.exemple.fr')
    expect(linkHost('http://exemple.fr:8080')).toBe('exemple.fr:8080')
    expect(linkHost('illisible')).toBe('illisible')
  })

  it('trouve les demandes en attente d’un groupe et celle d’une personne', () => {
    expect(ids(pendingRequests(requests, 'g'))).toEqual(['paul'])
    expect(requestOf(requests, 'g', 'lea')?.status).toBe('rejected')
    expect(requestOf(requests, 'g2', 'lea')).toBeUndefined()
  })

  it('propose les groupes des autres, sans les confidentiels ni les équipes', () => {
    const groups = [
      group({ id: 'mien', memberIds: ['moi'] }),
      group({ id: 'libre', access: 'open' }),
      group({ id: 'demande' }),
      group({ id: 'secret', access: 'confidential' }),
      group({ id: 'equipe', category: 'equipe' }),
      group({ id: 'equipe-demandee', category: 'equipe' }),
    ]
    expect(ids(groupsToDiscover(groups, [request('r', { groupId: 'equipe-demandee', personId: 'moi' })], 'moi'))).toEqual(['libre', 'demande', 'equipe-demandee'])
  })

  it('prévient de ce que change un départ', () => {
    expect(leaveWarning(group({ access: 'open' }), 'moi')).toBe('Quitter le groupe « Jardin » ?')
    expect(leaveWarning(group({ leaderId: 'moi' }), 'moi')).toMatch(/plus de responsable[\s\S]*envoyer une demande/)
    expect(leaveWarning(group({ access: 'confidential' }), 'moi')).toMatch(/ne le verrez plus/)
  })
})
