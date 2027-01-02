import { ArchiveRestore } from 'lucide-react'
import { NoticeLink } from '../../components/ui/NoticeLink'
import { plural } from '../../lib/format'
import { useInactivePeople } from './useInactivePeople'

/** Shown only when there is something to decide. A failure stays silent: the page itself says it. */
export function InactiveNotice({ className }: { className?: string }) {
  const { inactive } = useInactivePeople()
  if (inactive.length === 0) return null
  return (
    <NoticeLink to="/people/inactive" icon={ArchiveRestore} title={`${plural(inactive.length, 'fiche', 'fiches')} sans activité depuis 3 ans.`} className={className}>
      À garder ou à supprimer.
    </NoticeLink>
  )
}
