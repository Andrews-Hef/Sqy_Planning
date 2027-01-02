import { UserPlus } from 'lucide-react'
import { NoticeLink } from '../../../components/ui/NoticeLink'
import { plural } from '../../../lib/format'
import { useAppStore } from '../../../store/useAppStore'

/** Shown only when someone waits for an answer. */
export function AccountRequestsNotice({ className }: { className?: string }) {
  const waiting = useAppStore((s) => s.accountRequests.length)
  if (waiting === 0) return null
  return (
    <NoticeLink to="/settings/accounts" icon={UserPlus} title={`${plural(waiting, 'demande de compte', 'demandes de compte')} à valider.`} className={className}>
      À accepter ou à refuser.
    </NoticeLink>
  )
}
