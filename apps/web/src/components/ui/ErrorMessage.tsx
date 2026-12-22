import type { ReactNode } from 'react'
import { cn } from '../../lib/format'

/** Why a form or a list failed; read out by screen readers when it appears. */
export function ErrorMessage({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p role="alert" className={cn('rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700', className)}>
      {children}
    </p>
  )
}
