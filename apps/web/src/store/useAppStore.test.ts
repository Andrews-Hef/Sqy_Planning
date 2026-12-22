import type { CalendarEvent, Plan } from '@rassemble/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api'
import { useAppStore } from './useAppStore'

const plan: Plan = { id: 'p', serviceTypeId: 't', title: 'Culte', series: 'Avent', date: '2027-01-03T09:30:00.000Z', items: [], assignments: [] }
const event = { id: 'e', title: 'Repas', category: 'communaute', start: '2027-01-10T11:30:00.000Z', durationMin: 60, location: '', description: 'Un plat', checkInEnabled: false, bookings: [] } as CalendarEvent

/** JSON drops undefined: what the API would really receive. */
const sent = (body: unknown) => JSON.parse(JSON.stringify(body)) as unknown

afterEach(() => vi.restoreAllMocks())

describe('champ vidé à l’écran', () => {
  it('efface la série d’une célébration', () => {
    const update = vi.spyOn(api.plans, 'update').mockResolvedValue(plan)
    useAppStore.setState({ plans: [plan] })
    useAppStore.getState().updatePlan('p', { title: 'Culte', series: undefined })
    expect(sent(update.mock.calls[0][1])).toEqual({ title: 'Culte', series: null })
  })

  it('efface la description d’un événement, sans toucher à ce qui n’est pas envoyé', () => {
    const update = vi.spyOn(api.events, 'update').mockReturnValue(new Promise(() => {}))
    useAppStore.setState({ events: [event] })
    useAppStore.getState().updateEvent('e', { description: undefined })
    expect(sent(update.mock.calls[0][1])).toEqual({ description: null })
  })
})
