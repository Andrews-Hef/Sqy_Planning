import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { useLocation, useNavigationType, type NavigationType } from 'react-router-dom'

/** Where each history entry was left, until the page is reloaded. */
const positions = new Map<string, number>()

/** Where to scroll after a navigation; undefined to stay put. */
export function nextScroll({ type, samePage, saved }: { type: `${NavigationType}`; samePage: boolean; saved?: number }) {
  if (type === 'POP') return saved ?? 0
  // Only the address's parameters changed (filter, week…).
  return samePage ? undefined : 0
}

/** New page: back to the top. Back and forward: where it was left. `container` scrolls, or else the window. */
export function usePageScroll(container?: RefObject<HTMLElement | null>) {
  const { key, pathname } = useLocation()
  const type = useNavigationType()
  const shown = useRef<string>(undefined)

  // The browser would restore the window too, before the page is drawn.
  useEffect(() => {
    history.scrollRestoration = 'manual'
    return () => {
      history.scrollRestoration = 'auto'
    }
  }, [])

  // Before the browser paints, so the new page never shows at the old position.
  useLayoutEffect(() => {
    const scroller = container?.current ?? document.documentElement
    const top = nextScroll({ type, samePage: shown.current === pathname, saved: positions.get(key) })
    shown.current = pathname
    if (top !== undefined) scroller.scrollTo({ top, behavior: 'instant' })
    const save = () => positions.set(key, scroller.scrollTop)
    save()
    const target = container?.current ?? window
    target.addEventListener('scroll', save, { passive: true })
    return () => target.removeEventListener('scroll', save)
  }, [key, pathname, type, container])
}
