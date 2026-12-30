import { LoaderCircle } from 'lucide-react'

/** Fills the screen while the data or a part of the app loads. */
export function Loading() {
  return (
    <div role="status" className="flex h-full items-center justify-center text-ink-soft">
      <LoaderCircle className="mr-2 size-5 animate-spin" aria-hidden /> Chargement…
    </div>
  )
}
