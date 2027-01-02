import { createPortal } from 'react-dom'
import { useAccentStyle } from '../../lib/accent'
import { useDialog } from '../../lib/useDialog'
import { Sidebar } from './Sidebar'

/** The sidebar over the page, on a small screen. */
export function NavDrawer({ onClose }: { onClose: () => void }) {
  const accent = useAccentStyle()
  const ref = useDialog<HTMLDivElement>(onClose)
  return createPortal(
    <div className="fixed inset-x-0 top-(--banner,0px) bottom-0 z-40 bg-ink/15 lg:hidden" style={accent} onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Navigation" className="h-full w-60 rounded-r-4xl bg-white/60 outline-none" onClick={(e) => e.stopPropagation()}>
        <Sidebar onNavigate={onClose} />
      </div>
    </div>,
    document.body,
  )
}
