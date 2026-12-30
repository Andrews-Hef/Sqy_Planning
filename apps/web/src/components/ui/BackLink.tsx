import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'

/** Link to the parent page, above a page's title. */
export function BackLink({ to, children }: { to: string; children: string }) {
  return (
    <Link to={to} className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-ink">
      <ArrowLeft className="size-4" aria-hidden /> {children}
    </Link>
  )
}
