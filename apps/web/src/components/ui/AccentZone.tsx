import type { ReactNode } from 'react'
import { AccentContext, accentStyle } from '../../lib/accent'

/** Root of a layout: gives its accent colour to everything inside, including the modals opened from it. */
export function AccentZone({ color, className, children }: { color: string; className?: string; children: ReactNode }) {
  return (
    <AccentContext value={color}>
      <div className={className} style={accentStyle(color)}>
        {children}
      </div>
    </AccentContext>
  )
}
