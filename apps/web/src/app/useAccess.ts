import type { Permission } from '@rassemble/shared'
import { useAppStore } from '../store/useAppStore'
import { useIsAdmin } from '../store/useAuthStore'

export function useAccess() {
  const full = useIsAdmin()
  const permissions = useAppStore((s) => s.permissions)
  return { full, can: (key: Permission) => full || permissions.includes(key) }
}
