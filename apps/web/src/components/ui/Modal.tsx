import { X } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useAccentStyle } from '../../lib/accent'
import { cn } from '../../lib/format'
import { useDialog } from '../../lib/useDialog'
import { IconButton } from './Button'

interface Props {
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  size?: 'md' | 'lg'
}

export function Modal({ open, ...props }: Props & { open: boolean }) {
  return open ? <Dialog {...props} /> : null
}

function Dialog({ onClose, title, children, footer, size = 'md' }: Props) {
  const titleId = useId()
  // Rendered in <body>, outside the layout that sets --accent.
  const accent = useAccentStyle()
  const ref = useDialog<HTMLDivElement>(onClose)

  return createPortal(
    <div
      className="fixed inset-x-0 top-(--banner,0px) bottom-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/30 p-4 backdrop-blur-[2px] sm:pt-[8vh]"
      style={accent}
      onMouseDown={onClose}
    >
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn('w-full rounded-3xl bg-white shadow-clay outline-none', size === 'lg' ? 'max-w-2xl' : 'max-w-lg')}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-5 pt-5 pb-1">
          <h2 id={titleId} className="min-w-0 text-lg font-semibold">
            {title}
          </h2>
          <IconButton aria-label="Fermer" onClick={onClose}>
            <X className="size-4" />
          </IconButton>
        </div>
        <div className="px-5 py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}
