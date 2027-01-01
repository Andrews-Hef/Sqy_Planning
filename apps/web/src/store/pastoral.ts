import type { PastoralNote } from '@rassemble/shared'
import { api } from '../lib/api'
import type { Changes } from '../lib/changes'
import type { Slice } from './slice'

/** Pastoral notes, for those given the right. Never optimistic: nobody should believe a note is saved, or gone, when it is not. */
export interface PastoralActions {
  addPastoralNote: (input: Pick<PastoralNote, 'personId' | 'text'>, id: string) => Promise<void>
  updatePastoralNote: (id: string, patch: Changes<Pick<PastoralNote, 'text'>>) => Promise<void>
  removePastoralNote: (id: string) => Promise<void>
}

export const pastoralActions: Slice<PastoralActions> = ({ set }) => ({
  addPastoralNote: async (input, id) => {
    const note = await api.pastoralNotes.create({ ...input, id })
    set((s) => ({ pastoralNotes: [note, ...s.pastoralNotes.filter((n) => n.id !== note.id)] }))
  },
  updatePastoralNote: async (id, patch) => {
    const note = await api.pastoralNotes.update(id, patch)
    set((s) => ({ pastoralNotes: s.pastoralNotes.map((n) => (n.id === id ? note : n)) }))
  },
  removePastoralNote: async (id) => {
    await api.pastoralNotes.remove(id)
    set((s) => ({ pastoralNotes: s.pastoralNotes.filter((n) => n.id !== id) }))
  },
})
