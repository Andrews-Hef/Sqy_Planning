import { useEffect } from 'react'

/** Where an element was when it received the focus: from its parent up, with the place and look of the branch it was in. */
interface Step {
  parent: Element
  index: number
  branch: string
}

const trails = new WeakMap<Element, { path: string; steps: Step[] }>()

/** Two elements that look the same side by side are items of a list, whether it is a <ul> or not. */
const look = (el: Element) => `${el.tagName}.${el.getAttribute('class') ?? ''}`

function remember(el: Element) {
  const steps: Step[] = []
  for (let at = el; at.parentElement; at = at.parentElement) steps.push({ parent: at.parentElement, index: [...at.parentElement.children].indexOf(at), branch: look(at) })
  trails.set(el, { path: location.pathname, steps })
}

const PLACE = 'main, [role=dialog]'
const CONTROL = 'a, button, input, select, textarea'

/** The place left by something that is gone: the next item of its list, else the item it was in, else the title of its section. */
function placeOf(gone: Element): HTMLElement | null {
  const trail = trails.get(gone)
  // On another page, the focus starts again from the top.
  if (!trail || trail.path !== location.pathname) return null
  const step = trail.steps.find((s) => s.parent.isConnected)
  if (!step?.parent.closest(PLACE) || step.parent.closest('[inert]')) return null

  const next = step.parent.children[step.index] ?? step.parent.lastElementChild
  // Never the button beside it: pressing the key once more would do something else.
  if (next instanceof HTMLElement && look(next) === step.branch && !next.matches(CONTROL)) return next.matches('li, tr') ? next : (next.querySelector<HTMLElement>('h2, h3, h4') ?? next)
  const item = step.parent.closest<HTMLElement>('li, tr')
  if (item) return item
  for (let at: Element | null = step.parent; at; at = at.matches(PLACE) ? null : at.parentElement) {
    const title = at.querySelector<HTMLElement>('h1, h2, h3')
    if (title) return title
  }
  return step.parent.closest<HTMLElement>(PLACE)
}

/** Gives the focus back near something that has left the page, if nothing else has taken it. */
export function focusNear(gone: Element) {
  if (document.activeElement !== document.body) return
  const target = placeOf(gone)
  if (!target) return
  if (!target.hasAttribute('tabindex')) {
    target.tabIndex = -1
    target.addEventListener('blur', () => target.removeAttribute('tabindex'), { once: true })
  }
  target.focus({ preventScroll: true })
}

/**
 * Once for the whole app. A button that removes itself (delete, accept…) takes the focus with it, and
 * the keyboard would start again from the top of the page: the focus goes to the place it leaves.
 */
export function useFocusKeeper() {
  useEffect(() => {
    let last: Element | null = null
    const onFocus = (e: FocusEvent) => {
      last = e.target instanceof Element && e.target !== document.body ? e.target : null
      if (last) remember(last)
    }
    // The user left it by clicking elsewhere. Read after React has removed it, if that is why.
    const onBlur = (e: FocusEvent) => {
      const left = e.target
      queueMicrotask(() => {
        if (last === left && last?.isConnected && !last.matches(':disabled') && document.activeElement === document.body) last = null
      })
    }
    const observer = new MutationObserver(() => {
      if (!last || last.isConnected) return
      const gone = last
      last = null
      focusNear(gone)
    })
    document.addEventListener('focusin', onFocus)
    document.addEventListener('focusout', onBlur)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      document.removeEventListener('focusin', onFocus)
      document.removeEventListener('focusout', onBlur)
      observer.disconnect()
    }
  }, [])
}
