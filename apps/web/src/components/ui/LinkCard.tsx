import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Card } from './Card'

/** A whole card that opens a page. `heading` when its title starts a part of the page. */
export function LinkCard({ to, title, heading = false, children }: { to: string; title: string; heading?: boolean; children?: ReactNode }) {
  const Title = heading ? 'h2' : 'div'
  return (
    <Link to={to} className="block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)">
      <Card className="flex items-center gap-3 p-4 transition hover:border-(--accent)">
        <div className="min-w-0 flex-1">
          <Title className="font-semibold">{title}</Title>
          {children && <div className="mt-0.5 text-sm text-ink-soft">{children}</div>}
        </div>
        <ChevronRight className="size-4 shrink-0 text-ink-soft" aria-hidden />
      </Card>
    </Link>
  )
}
