import type { RequestDesk, RequestSettings } from '@rassemble/shared'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '../lib/api'
import { ApiError } from '../lib/http'
import { exceedsRequestSize } from '../lib/requestSize'
import { useAppStore } from './useAppStore'
import { useConnectionStore } from './useConnectionStore'

const desk: RequestDesk = {
  revision: 1, departments: [], circuits: [], receives: [{ id: 'd', name: 'Test' }], mine: [],
  inbox: [{ id: 'secret', departmentId: 'd', title: 'Titre', authorName: 'Essai', departmentName: 'Test',
    questions: [], answers: [], history: [], blocked: false, state: 'pending', revision: 1, circuitName: 'C', createdAt: '2027-01-03T08:00:00Z' }],
}
const settings: RequestSettings = { revision: 2, departments: [], circuits: [] }
function pendingDesk() {
  let resolve!: (desk: RequestDesk) => void
  const promise = new Promise<RequestDesk>((done) => { resolve = done })
  return { promise, resolve }
}

const read = useAppStore.getState
let close: (() => void) | undefined
afterEach(() => {
  close?.()
  read().clear()
  useConnectionStore.getState().setInterrupted(false)
  vi.restoreAllMocks()
})

it('ne charge rien hors de la page et ignore une lecture terminée après fermeture', async () => {
  const request = pendingDesk()
  const spy = vi.spyOn(api.departmentRequests, 'desk').mockReturnValue(request.promise)
  await read().refreshRequests()
  expect(spy).not.toHaveBeenCalled()
  close = read().openRequests('desk')
  close()
  request.resolve(desk)
  await request.promise
  expect(read().requestDesk).toBeUndefined()
})

it('ne rétablit pas un accès périmé après une actualisation plus récente', async () => {
  const request = pendingDesk()
  vi.spyOn(api.departmentRequests, 'desk').mockReturnValueOnce(request.promise).mockResolvedValue({ ...desk, inbox: [], receives: [] })
  close = read().openRequests('desk')
  await read().refreshRequests()
  request.resolve(desk)
  await request.promise
  expect(read().requestDesk?.receives).toEqual([])
  expect(read().requestDesk?.inbox).toEqual([])
})

it('vide la boîte dès une coupure, recharge après la panne et efface les données à la déconnexion', async () => {
  vi.spyOn(api.departmentRequests, 'desk').mockResolvedValue(desk)
  close = read().openRequests('desk')
  await read().refreshRequests()
  expect(read().requestDesk?.inbox).toHaveLength(1)
  useConnectionStore.getState().setInterrupted(true)
  expect(read().requestDesk?.inbox).toEqual([])
  useConnectionStore.getState().setInterrupted(false)
  await read().refreshRequests()
  expect(read().requestDesk?.inbox).toHaveLength(1)
  read().clear()
  expect(read().requestDesk).toBeUndefined()
})

it('maintient les réglages pendant une panne et les retire si les droits sont révoqués', async () => {
  const spy = vi.spyOn(api.departmentRequests, 'settings').mockResolvedValue(settings)
  close = read().openRequests('settings')
  await read().refreshRequests()
  spy.mockRejectedValueOnce(new Error('Hors ligne'))
  await read().refreshRequests()
  expect(read().requestSettings).toEqual(settings)
  spy.mockRejectedValueOnce(new ApiError('Accès retiré', 403))
  await read().refreshRequests()
  expect(read().requestSettings).toBeUndefined()
})

it('réglages : une confirmation demandée ne recharge rien, un conflit relit les réglages', async () => {
  const reading = vi.spyOn(api.departmentRequests, 'settings').mockResolvedValue(settings)
  close = read().openRequests('settings')
  await read().refreshRequests()
  reading.mockClear()
  const changes = { departments: [], circuits: [], removedDepartments: [{ id: 'd', revision: 1 }], removedCircuits: [] }
  const saving = vi.spyOn(api.departmentRequests, 'save').mockRejectedValueOnce(new ApiError('1 volet en cours', 409, 1))
  await expect(read().saveRequestSettings(changes)).rejects.toThrow('1 volet')
  expect(reading).not.toHaveBeenCalled()
  saving.mockRejectedValueOnce(new ApiError('Déjà modifié', 409))
  await expect(read().saveRequestSettings(changes, 1)).rejects.toThrow('Déjà modifié')
  expect(saving).toHaveBeenLastCalledWith(changes, 1)
  expect(reading).toHaveBeenCalledOnce()
})

it('mesure la taille cumulée du JSON en octets, accents compris', () => {
  expect(exceedsRequestSize({ answers: ['a'.repeat(60_000)] })).toBe(false)
  expect(exceedsRequestSize({ answers: ['é'.repeat(60_000)] })).toBe(true)
})
