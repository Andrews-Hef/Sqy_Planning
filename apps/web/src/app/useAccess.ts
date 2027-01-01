import type { Permission } from '@rassemble/shared'
import { useAppStore } from '../store/useAppStore'
import { useIsAdmin } from '../store/useAuthStore'

/** Given account by account: being an admin does not give them. */
const PERSONAL: Permission[] = ['giving', 'pastoral']

export function useAccess() {
  const full = useIsAdmin()
  const permissions = useAppStore((s) => s.permissions)
  return { full, can: (key: Permission) => (full && !PERSONAL.includes(key)) || permissions.includes(key) }
}
