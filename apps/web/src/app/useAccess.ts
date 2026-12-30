import type { Permission } from '@rassemble/shared'
import { useAppStore } from '../store/useAppStore'
import { useIsAdmin } from '../store/useAuthStore'

export function useAccess() {
  const full = useIsAdmin()
  const permissions = useAppStore((s) => s.permissions)
  // Being an admin gives every right but the gifts.
  return { full, can: (key: Permission) => (full && key !== 'giving') || permissions.includes(key) }
}
