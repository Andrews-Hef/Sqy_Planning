import type { Group } from '@rassemble/shared'
import { useAppStore } from '../../store/useAppStore'
import { useAuthStore } from '../../store/useAuthStore'

/** The group's leader and admins manage its meetings and requests (the API checks it too). */
export function useCanManageGroup(group?: Group): boolean {
  const me = useAppStore((s) => s.currentUserId)
  const isAdmin = useAuthStore((s) => s.session?.user.role === 'admin')
  return isAdmin || (!!group && group.leaderId === me)
}
