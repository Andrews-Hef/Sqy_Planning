import { Eye } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '../store/useAuthStore'
import { useViewAsStore, type View } from '../store/useViewAsStore'

/** Over every page while a super-admin sees the app as someone else. Opens the home page of that person, then goes back to their fiche. */
export function ViewAsBanner() {
  const view = useViewAsStore((s) => s.view)
  const shown = useRef(view)
  const navigate = useNavigate()

  useEffect(() => {
    const left = shown.current
    shown.current = view
    if (view && view !== left) void navigate('/', { replace: true })
    else if (!view && left && useAuthStore.getState().session) void navigate(`/people/${left.user.personId}`, { replace: true })
  }, [view, navigate])

  return view && <Banner key={view.accessToken} view={view} />
}

function Banner({ view }: { view: View }) {
  const leave = useViewAsStore((s) => s.leave)
  const end = useViewAsStore((s) => s.end)
  const bar = useRef<HTMLElement>(null)
  const text = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    const timer = setTimeout(() => end(view), view.endsAt - Date.now())
    return () => clearTimeout(timer)
  }, [view, end])

  // Read out by screen readers: the button that opened the mode is gone.
  useEffect(() => text.current?.focus(), [])

  // The pages start below it (index.css), however many lines the name takes.
  useLayoutEffect(() => {
    const root = document.documentElement
    const observer = new ResizeObserver(() => root.style.setProperty('--banner', `${bar.current?.offsetHeight ?? 0}px`))
    observer.observe(bar.current!)
    return () => {
      observer.disconnect()
      root.style.removeProperty('--banner')
    }
  }, [])

  return (
    <aside ref={bar} aria-label="Voir comme" className="fixed inset-x-0 top-0 z-60 bg-ink px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2 text-white">
      <div className="mx-auto flex max-w-6xl items-center gap-3">
        <Eye className="size-5 shrink-0" aria-hidden />
        <p ref={text} tabIndex={-1} className="min-w-0 flex-1 text-sm outline-none wrap-anywhere">
          Vous voyez l’application comme <b>{view.name}</b> · lecture seule
        </p>
        <button
          type="button"
          onClick={leave}
          className="min-h-10 shrink-0 rounded-2xl bg-white px-4 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          Quitter
        </button>
      </div>
    </aside>
  )
}
