import type { AuthUser, ViewAsSession } from '@rassemble/shared'
import { create } from 'zustand'

/** « Voir comme »: a super-admin looks at the app through someone else's account. The API only lets them read. */
export interface View {
  accessToken: string
  /** On the clock of this device. */
  endsAt: number
  user: AuthUser
  /** First and last name of the person seen. */
  name: string
}

interface ViewAsState {
  view: View | null
  /** Why it ended by itself, for the super-admin back on their own account. */
  notice: string | null
  start: (access: ViewAsSession, name: string) => void
  leave: () => void
  /** Too late, or refused by the API. Does nothing if `view` has been left since. */
  end: (view: View) => void
  dismissNotice: () => void
}

/**
 * In memory only: the mode belongs to this tab, and a reload goes back to the super-admin. Their own session stays
 * in useAuthStore, untouched. Each change empties the data (lib/session.ts).
 */
export const useViewAsStore = create<ViewAsState>()((set, get) => ({
  view: null,
  notice: null,
  start: ({ accessToken, expiresInMs, user }, name) => set({ view: { accessToken, endsAt: Date.now() + expiresInMs, user, name }, notice: null }),
  leave: () => set({ view: null, notice: null }),
  end: (view) => {
    if (get().view !== view) return
    const why = Date.now() >= view.endsAt ? 'Le temps est écoulé' : `Le compte de ${view.name} ou le vôtre a changé`
    set({ view: null, notice: `${why} : vous êtes de retour avec votre compte.` })
  },
  dismissNotice: () => set({ notice: null }),
}))

export const useViewing = () => useViewAsStore((s) => !!s.view)
