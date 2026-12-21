import type { AuthResponse, AuthUser } from '@rassemble/shared'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { postJson, toApiError } from '../lib/http'
import { useConnectionStore } from './useConnectionStore'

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
        const current = get().session
        if (!current) return 'ended'
        // Several requests may hit a 401 at once: refresh only once.
        refreshing ??= (async (): Promise<RefreshOutcome> => {
          const { setInterrupted } = useConnectionStore.getState()
          try {
            const res = await postJson('/auth/refresh', { refreshToken: current.refreshToken })
            if (!res.ok && res.status !== 401) throw await toApiError(res)
            const next = res.ok ? ((await res.json()) as AuthResponse) : null
            setInterrupted(false)
            // Signed out, or signed in again, in the meantime: this answer is about a session already left.
            if (get().session !== current) return get().session ? 'refreshed' : 'ended'
            set({ session: next && { accessToken: next.accessToken, refreshToken: next.refreshToken, user: next.user } })
            return next ? 'refreshed' : 'ended'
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
    { name: 'rassemble-auth', partialize: ({ session }) => ({ session }) },
  ),
)

export const useCurrentUser = () => useAuthStore((s) => s.session?.user ?? null)
export const useIsAdmin = () => useAuthStore((s) => s.session?.user.role === 'admin')
