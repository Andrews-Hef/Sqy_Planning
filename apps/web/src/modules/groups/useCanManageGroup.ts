import type { Group } from '@rassemble/shared'
import { useAppStore } from '../../store/useAppStore'
import { useIsAdmin } from '../../store/useAuthStore'

/** The group's leader and admins manage its meetings and requests (the API checks it too). */
export function useCanManageGroup(group?: Group): boolean {
  const me = useAppStore((s) => s.currentUserId)
  const isAdmin = useIsAdmin()
  return isAdmin || (!!group && group.leaderId === me)
}
