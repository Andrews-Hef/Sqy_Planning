import type { Form, FormAnswer } from '@rassemble/shared'
import { api, type FormInput, type FormUpdate } from '../lib/api'
import { put, type Slice } from './slice'

export interface FormsActions {
  // Forms (admin). Not optimistic: the server says when answers would be lost.
  addForm: (input: FormInput, id: string) => Promise<void>
  updateForm: (id: string, input: FormUpdate) => Promise<void>
  setFormOpen: (id: string, open: boolean) => Promise<void>
  removeForm: (id: string, confirmedLoss?: number) => Promise<void>
  // The current user's own response. Not optimistic: the form may have closed or changed.
  respondToForm: (form: Form, answers: FormAnswer[]) => Promise<void>
  withdrawFormResponse: (formId: string) => Promise<void>
}

export const formsActions: Slice<FormsActions> = ({ set, get, answering }) => {
  /** The latest first. */
  const putForm = (form: Form) => set((s) => ({ forms: put(s.forms, form).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }))

  return {
    // ── Forms ──
    addForm: async (input, id) => putForm(await api.forms.create({ ...input, id })),
    updateForm: async (id, input) => {
      putForm(await api.forms.update(id, input))
      // Answers may have been erased, the admin's own included.
      if (input.confirmedLoss) await get().load()
    },
    setFormOpen: async (id, open) => putForm(await (open ? api.forms.open(id) : api.forms.close(id))),
    removeForm: async (id, confirmedLoss) => {
      await api.forms.remove(id, confirmedLoss)
      set((s) => ({ forms: s.forms.filter((f) => f.id !== id), formResponses: s.formResponses.filter((r) => r.formId !== id), formCounts: s.formCounts.filter((c) => c.formId !== id) }))
    },
    respondToForm: async (form, answers) => {
      const response = await answering(api.forms.respond(form.id, form.revision, answers))
      set((s) => ({ formResponses: [...s.formResponses.filter((r) => r.formId !== form.id), response] }))
      // An admin also sees the counts.
      void get().load()
    },
    withdrawFormResponse: async (formId) => {
      await answering(api.forms.withdraw(formId))
      set((s) => ({ formResponses: s.formResponses.filter((r) => r.formId !== formId) }))
      void get().load()
    },
  }
}
