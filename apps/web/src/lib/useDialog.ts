import { useEffect, useRef, useState } from 'react'
import { focusNear } from './useFocusKeeper'

/** What had the focus when each window opened. */
const openers = new WeakMap<Element, Element | null>()

/** What opened a window or, if it was in another window closed since (Voir → Modifier), what opened that one. */
function stillThere(opener: Element | null) {
  while (opener && !opener.isConnected) opener = openers.get(opener.closest('[role=dialog]') ?? opener) ?? null
  return opener
}

/**
 * Keyboard behaviour of a window opened over the app, for a component that only exists while
 * it is open and is rendered in <body>: the focus goes in, stays in (everything behind is inert),
 * and returns to what opened it. Escape closes the one on top. Give the ref to the window, with tabIndex -1.
 */
export function useDialog<T extends HTMLElement>(onClose: () => void) {
  const ref = useRef<T>(null)
  // Read during the first render: an autoFocus field takes the focus before the effects run.
  const [opener] = useState(() => document.activeElement)

  useEffect(() => {
    const win = ref.current
    if (win) openers.set(win, opener)
    const behind = [...document.body.children].filter((el): el is HTMLElement => el instanceof HTMLElement && !el.inert && !el.contains(win))
    for (const el of behind) el.inert = true
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    if (!win?.contains(document.activeElement)) win?.focus()
    return () => {
      for (const el of behind) el.inert = false
      document.body.style.overflow = overflow
      // Still on the page when React only runs the effects twice (StrictMode, in development).
      if (win?.isConnected) return
      const target = stillThere(opener)
      // A window opened by this one has already taken the focus.
      if (target instanceof HTMLElement && document.activeElement === document.body) target.focus({ preventScroll: true })
      // What opened it has been deleted from it.
      else if (opener && !target) focusNear(opener)
    }
  }, [opener])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Another window is open over this one.
      if (e.key !== 'Escape' || ref.current?.closest('[inert]')) return
      e.stopImmediatePropagation()
      onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return ref
}
