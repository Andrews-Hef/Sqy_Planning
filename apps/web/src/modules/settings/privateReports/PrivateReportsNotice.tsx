import { Flag } from 'lucide-react'
import { NoticeLink } from '../../../components/ui/NoticeLink'
import { plural } from '../../../lib/format'
import { useAppStore } from '../../../store/useAppStore'

/** Shown only when a reported message waits. */
export function PrivateReportsNotice({ className }: { className?: string }) {
  const waiting = useAppStore((s) => s.privateReports)
  if (!waiting) return null
  return (
    <NoticeLink to="/settings/reports" icon={Flag} title={`${plural(waiting, 'message signalé', 'messages signalés')} à traiter.`} className={className}>
      Par la personne qui l’a reçu.
    </NoticeLink>
  )
}
