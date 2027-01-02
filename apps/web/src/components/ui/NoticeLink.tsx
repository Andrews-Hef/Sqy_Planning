import { ArrowRight, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { colorOf } from '../../app/modules'
import { accentStyle } from '../../lib/accent'
import { cn } from '../../lib/format'

/** Something about people waits for a decision: one line that opens the page where it is taken. */
export function NoticeLink({ to, icon: Icon, title, children, className }: { to: string; icon: LucideIcon; title: string; children: ReactNode; className?: string }) {
  return (
    <Link to={to} style={accentStyle(colorOf('people'))} className={cn('flex items-center gap-3 rounded-3xl bg-white px-5 py-4 text-sm shadow-clay transition hover:-translate-y-0.5', className)}>
      <Icon className="size-5 shrink-0 text-(--accent)" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="font-semibold">{title}</span> <span className="text-ink-soft">{children}</span>
      </span>
      <ArrowRight className="size-4 shrink-0 text-(--accent)" aria-hidden />
    </Link>
  )
}
