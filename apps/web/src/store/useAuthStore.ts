import type { AuthResponse, AuthUser } from '@rassemble/shared'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface Session {
  accessToken: string
  refreshToken: string
  user: AuthUser
}

interface AuthState {
  session: Session | null
  login: (email: string, password: string) => Promise<AuthUser>
  logout: () => void
  /** Adopt tokens returned by the API (password change, invitation accepted). */
  setSession: (res: AuthResponse) => void
  /** Exchange the refresh token for new tokens. Returns false when the session is over. */
  refresh: () => Promise<boolean>
}

let refreshing: Promise<boolean> | null = null

/** Session (tokens + user), kept in localStorage so a reload stays signed in. */
export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      session: null,

      login: async (email, password) => {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email, password }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(res.status === 401 ? 'E-mail ou mot de passe incorrect.' : (data.message ?? 'Connexion impossible.'))
        const { accessToken, refreshToken, user } = data as AuthResponse
        set({ session: { accessToken, refreshToken, user } })
        return user
      },

      logout: () => set({ session: null }),
      setSession: ({ accessToken, refreshToken, user }) => set({ session: { accessToken, refreshToken, user } }),

      refresh: () => {
        // Several requests may hit a 401 at once: refresh only once.
        refreshing ??= (async () => {
          const current = get().session
          if (!current) return false
          try {
            const res = await fetch('/api/auth/refresh', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ refreshToken: current.refreshToken }),
            })
            if (!res.ok) throw new Error()
            const { accessToken, refreshToken, user } = (await res.json()) as AuthResponse
            set({ session: { accessToken, refreshToken, user } })
            return true
          } catch {
            set({ session: null })
            return false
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
