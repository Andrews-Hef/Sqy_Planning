import type { Donation } from '@rassemble/shared'
import { api } from '../lib/api'
import { uid, type Slice } from './slice'

export interface GivingActions {
  // Giving
  addDonation: (input: Omit<Donation, 'id'>) => string
}

export const givingActions: Slice<GivingActions> = ({ set, sync }) => ({
  // ── Giving ── (the server sets the date, and the giver for members)
  addDonation: (input) => {
    const id = uid()
    set((s) => ({ donations: [{ ...input, id }, ...s.donations] }))
    const { date: _d, ...rest } = input
    sync(api.donations.create({ ...rest, id }), (d) => set((s) => ({ donations: s.donations.map((x) => (x.id === id ? d : x)) })))
    return id
  },
})
