import type { CustomField, Plan } from '@rassemble/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api'
import { useAppStore } from './useAppStore'

const state = useAppStore.getState
const named = (...ids: string[]) => ids.map((id) => ({ id }))

/** The answer may be lost: the neighbour tells the API what was wanted, so a second click does not move twice. */
describe('monter ou descendre une ligne envoie le voisin à dépasser', () => {
  beforeEach(() => useAppStore.setState({ plans: [{ id: 'p', items: named('a', 'b', 'c') }] as Plan[], customFields: named('a', 'b', 'c') as CustomField[] }))
  afterEach(() => {
    vi.restoreAllMocks()
    state().clear()
  })

  it('déroulé : le voisin tel qu’affiché, à chaque clic', () => {
    const move = vi.spyOn(api.plans, 'moveItem').mockReturnValue(new Promise(() => {}))
    state().movePlanItem('p', 'c', -1)
    state().movePlanItem('p', 'c', -1)
    expect(move.mock.calls).toEqual([['p', 'c', -1, 'b'], ['p', 'c', -1, 'a']])
  })

  it('champs personnalisés : l’écran n’a pas bougé, le second envoi est le même', async () => {
    const move = vi.spyOn(api.customFields, 'move').mockRejectedValueOnce(new Error('coupure')).mockResolvedValueOnce(named('b', 'a', 'c') as CustomField[])
    await expect(state().moveCustomField('a', 1)).rejects.toThrow('coupure')
    await state().moveCustomField('a', 1)
    expect(move.mock.calls).toEqual([['a', 1, 'b'], ['a', 1, 'b']])
    expect(state().customFields.map((f) => f.id)).toEqual(['b', 'a', 'c'])
  })
})
