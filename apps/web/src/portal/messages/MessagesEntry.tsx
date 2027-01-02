import { Mail } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { colorOf } from '../../app/modules'
import { accentStyle } from '../../lib/accent'
import { plural } from '../../lib/format'
import { unreadPrivateMessages } from '../../store/privateMessages'
import { useAppStore } from '../../store/useAppStore'

/** In the header of the portal: my private messages, and how many are new. */
export function MessagesEntry() {
  const unread = useAppStore(unreadPrivateMessages)
  if (unread === undefined) return null
  const label = unread ? `Messages, ${plural(unread, 'non lu')}` : 'Messages'
  return (
    <NavLink
      to="/portal/messages"
      aria-label={label}
      title={label}
      style={accentStyle(colorOf('groups'))}
      className="relative inline-flex size-8 shrink-0 items-center justify-center rounded-2xl text-ink-soft transition hover:bg-(--accent)/8 hover:text-ink aria-[current=page]:text-(--accent)"
    >
      <Mail className="size-4" aria-hidden />
      {unread > 0 && (
        <span aria-hidden className="absolute -top-1 -right-1 min-w-4.5 rounded-full accent-fill px-1 text-center text-[11px] leading-4.5 font-bold text-white">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </NavLink>
  )
}
