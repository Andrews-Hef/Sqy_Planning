import type { RequestDecision, RequestSettingsUpdate, RequestSubmission } from '@rassemble/shared'
import { api } from '../lib/api'
import { ApiError } from '../lib/http'
import { useConnectionStore } from './useConnectionStore'
import type { Slice } from './slice'

type Page = 'desk' | 'settings'

export interface DepartmentRequestActions {
  openRequests: (page: Page) => () => void
  refreshRequests: () => Promise<void>
  saveRequestSettings: (changes: RequestSettingsUpdate, confirmedLoss?: number) => Promise<void>
  submitDepartmentRequest: (input: RequestSubmission) => Promise<void>
  decideDepartmentPart: (id: string, input: RequestDecision) => Promise<void>
  withdrawDepartmentRequest: (id: string) => Promise<void>
}

const emptyPage = { requestDesk: undefined, requestSettings: undefined, requestRead: undefined, requestError: undefined }

/** Private requests only live in memory while this page is open. Never put them into bootstrap or localStorage. */
export const departmentRequestActions: Slice<DepartmentRequestActions> = ({ set, get }) => {
  const write = async (result: Promise<unknown>) => {
    try {
      await result
    } catch (error) {
      // A stale decision, a withdrawn request or a removed recipient changes the visible inbox.
      if (error instanceof ApiError && [403, 404, 409].includes(error.status)) await get().refreshRequests()
      throw error
    }
    await get().refreshRequests()
  }

  return {
    openRequests: (page) => {
      set({ ...emptyPage, requestPage: page })
      const unsubscribe = useConnectionStore.subscribe(({ interrupted }) => {
        if (interrupted && get().requestPage === 'desk') {
          const desk = get().requestDesk
          if (desk?.inbox.length) set({ requestDesk: { ...desk, inbox: [] } })
        }
      })
      void get().refreshRequests()
      return () => {
        unsubscribe()
        if (get().requestPage === page) set({ ...emptyPage, requestPage: undefined })
      }
    },
    refreshRequests: async () => {
      const page = get().requestPage
      if (!page) return
      const requestRead = Symbol()
      set({ requestRead })
      try {
        const data = page === 'desk' ? { requestDesk: await api.departmentRequests.desk() } : { requestSettings: await api.departmentRequests.settings() }
        if (get().requestRead === requestRead) set({ ...data, requestError: undefined })
      } catch (error) {
        if (get().requestRead !== requestRead) return
        const denied = error instanceof ApiError && (error.status === 401 || error.status === 403)
        // Keep forms mounted after a network interruption, but drop the inbox until access is confirmed again.
        const stale = get().requestDesk
        set({
          ...(denied ? emptyPage : stale ? { requestDesk: { ...stale, inbox: [] } } : {}),
          requestError: (error as Error).message,
        })
      }
    },
    saveRequestSettings: async (changes, confirmedLoss) => {
      try {
        const saved = await api.departmentRequests.save(changes, confirmedLoss)
        if (get().requestPage !== 'settings') return
        if ((get().requestSettings?.revision ?? 0) <= saved.revision) {
          set({ requestSettings: saved, requestError: undefined, requestRead: undefined })
        }
      } catch (error) {
        // Not when only asked to confirm: nothing has changed.
        if (error instanceof ApiError && error.status === 409 && error.loss === undefined) await get().refreshRequests()
        throw error
      }
    },
    submitDepartmentRequest: (input) => write(api.departmentRequests.submit(input)),
    decideDepartmentPart: (id, input) => write(api.departmentRequests.decide(id, input)),
    withdrawDepartmentRequest: (id) => write(api.departmentRequests.withdraw(id)),
  }
}
