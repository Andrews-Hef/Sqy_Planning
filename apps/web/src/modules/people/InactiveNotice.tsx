import { ArchiveRestore, ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { colorOf } from '../../app/modules'
import { accentStyle } from '../../lib/accent'
import { cn, plural } from '../../lib/format'
import { useInactivePeople } from './useInactivePeople'

/** Shown only when there is something to decide. A failure stays silent: the page itself says it. */
export function InactiveNotice({ className }: { className?: string }) {
  const { inactive } = useInactivePeople()
  if (inactive.length === 0) return null
  return (
    <Link to="/people/inactive" style={accentStyle(colorOf('people'))} className={cn('flex items-center gap-3 rounded-3xl bg-white px-5 py-4 text-sm shadow-clay transition hover:-translate-y-0.5', className)}>
      <ArchiveRestore className="size-5 shrink-0 text-(--accent)" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="font-semibold">{plural(inactive.length, 'fiche', 'fiches')} sans activité depuis 3 ans.</span> <span className="text-ink-soft">À garder ou à supprimer.</span>
      </span>
      <ArrowRight className="size-4 shrink-0 text-(--accent)" aria-hidden />
    </Link>
  )
}
