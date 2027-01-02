import type { Donation } from '@rassemble/shared'
import type { Changes } from '../lib/changes'
import { api } from '../lib/api'
import { nullify, type Slice } from './slice'

export interface GivingActions {
  // Giving
  addDonation: (input: Omit<Donation, 'id' | 'date'>, id: string) => Promise<void>
  updateDonation: (id: string, changes: Changes<Omit<Donation, 'id' | 'date'>>) => Promise<void>
  removeDonation: (id: string) => Promise<void>
}

export const givingActions: Slice<GivingActions> = ({ set }) => ({
  // ── Giving ── (the server sets the date)
  addDonation: async (input, id) => {
    const donation = await api.donations.create({ ...input, id })
    set((s) => ({ donations: [donation, ...s.donations.filter((d) => d.id !== donation.id)] }))
  },
  updateDonation: async (id, changes) => {
    const donation = await api.donations.update(id, nullify(changes))
    set((s) => ({ donations: s.donations.map((d) => (d.id === id ? donation : d)) }))
  },
  removeDonation: async (id) => {
    await api.donations.remove(id)
    set((s) => ({ donations: s.donations.filter((d) => d.id !== id) }))
  },
})
