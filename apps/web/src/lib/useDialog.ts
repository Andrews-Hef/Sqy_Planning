import { useEffect, useRef, useState } from 'react'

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
    const behind = [...document.body.children].filter((el): el is HTMLElement => el instanceof HTMLElement && !el.inert && !el.contains(win))
    for (const el of behind) el.inert = true
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    if (!win?.contains(document.activeElement)) win?.focus()
    return () => {
      for (const el of behind) el.inert = false
      document.body.style.overflow = overflow
      // Still on the page when React only runs the effects twice (StrictMode, in development).
      if (!win?.isConnected && opener instanceof HTMLElement) opener.focus({ preventScroll: true })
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
