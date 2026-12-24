import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '../../lib/format'

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-2xl border border-line bg-white shadow-[0_1px_2px_rgba(27,36,64,0.04)]', className)} {...rest} />
}

/** Said in place of a list that has nothing to show. */
export function EmptyCard({ children }: { children: ReactNode }) {
  return <Card className="px-4 py-6 text-center text-sm text-ink-soft">{children}</Card>
}

export function CardHeader({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
      <div className="min-w-0">
        <h2 className="font-semibold text-ink">{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-ink-soft">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}
