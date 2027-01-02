import type { AuthResponse, AuthUser } from '@rassemble/shared'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { postJson, readLimit, toApiError } from '../lib/http'
import { useConnectionStore } from './useConnectionStore'
import { useViewAsStore } from './useViewAsStore'

export interface Session {
  accessToken: string
  refreshToken: string
  user: AuthUser
}

/** `ended`: the server refused the session. `interrupted`: no usable answer, the session is kept. */
type RefreshOutcome = 'refreshed' | 'ended' | 'interrupted'

interface AuthState {
  session: Session | null
  login: (email: string, password: string) => Promise<AuthUser>
  logout: () => void
  /** Adopt tokens returned by the API (password change, invitation accepted). */
  setSession: (res: AuthResponse) => void
  /** Exchange the refresh token for new tokens. Only a refusal (401) signs the person out. */
  refresh: () => Promise<RefreshOutcome>
}

/** Its localStorage key, shared by every tab of this browser. */
export const SESSION_KEY = 'rassemble-auth'

let refreshing: Promise<RefreshOutcome> | null = null

/** Session (tokens + user), kept in localStorage so a reload stays signed in. */
export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      session: null,

      login: async (email, password) => {
        const res = await postJson('/auth/login', { email, password })
        if (!res.ok) throw await toApiError(res)
        const { accessToken, refreshToken, user } = (await res.json()) as AuthResponse
        useConnectionStore.getState().setInterrupted(false)
        set({ session: { accessToken, refreshToken, user } })
        return user
      },

      logout: () => set({ session: null }),
      setSession: ({ accessToken, refreshToken, user }) => set({ session: { accessToken, refreshToken, user } }),

      refresh: async () => {
        const userId = get().session?.user.id
        // Another tab may have renewed or changed the session since.
        adoptStoredSession()
        const current = get().session
        if (!current || current.user.id !== userId) return 'ended'
        // Several requests may hit a 401 at once: refresh only once.
        refreshing ??= (async (): Promise<RefreshOutcome> => {
          const { setInterrupted } = useConnectionStore.getState()
          try {
            const res = await postJson('/auth/refresh', { refreshToken: current.refreshToken }, readLimit())
            if (!res.ok && res.status !== 401) throw await toApiError(res)
            const next = res.ok ? ((await res.json()) as AuthResponse) : null
            setInterrupted(false)
            adoptStoredSession()
            // Otherwise it was replaced in the meantime, here or in another tab: this answer is about a session already left.
            if (get().session === current) set({ session: next && { accessToken: next.accessToken, refreshToken: next.refreshToken, user: next.user } })
            // Never replay a request under someone else's name.
            return get().session?.user.id === userId ? 'refreshed' : 'ended'
          } catch {
            setInterrupted(true)
            return 'interrupted'
          } finally {
            refreshing = null
          }
        })()
        return refreshing
      },
    }),
    {
      name: SESSION_KEY,
      partialize: ({ session }) => ({ session }),
      // Nothing stored means signed out. The same session keeps its object, so nothing renders again.
      merge: (stored, state) => {
        const session = (stored as Pick<AuthState, 'session'> | undefined)?.session ?? null
        const same = session?.accessToken === state.session?.accessToken && session?.refreshToken === state.session?.refreshToken
        return same ? state : { ...state, session }
      },
    },
  ),
)

/** Takes the session as the last tab to change it left it. Reads only, so tabs never answer each other. */
export const adoptStoredSession = () => void useAuthStore.persist.rehydrate()

/** Whose rights apply in this tab: the person seen with « Voir comme », or else who signed in. */
export const currentAccess = () => useViewAsStore.getState().view ?? useAuthStore.getState().session

export function useCurrentUser(): AuthUser | undefined {
  const own = useAuthStore((s) => s.session?.user)
  return useViewAsStore((s) => s.view?.user) ?? own
}

export const useIsAdmin = () => useCurrentUser()?.role === 'admin'
