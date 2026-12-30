import type { Donation } from '@rassemble/shared'
import { api } from '../lib/api'
import type { Slice } from './slice'

export interface GivingActions {
  // Giving
  addDonation: (input: Omit<Donation, 'id' | 'date'>, id: string) => Promise<void>
}

export const givingActions: Slice<GivingActions> = ({ set }) => ({
  // ── Giving ── (the server sets the date)
  addDonation: async (input, id) => {
    const donation = await api.donations.create({ ...input, id })
    set((s) => ({ donations: [donation, ...s.donations.filter((d) => d.id !== donation.id)] }))
  },
})
