import { CircleAlert, LoaderCircle, X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { Button } from '../components/ui/Button'
import { useRealtime } from '../lib/realtime'
import { useAppStore } from '../store/useAppStore'
import { useAuthStore } from '../store/useAuthStore'

/** Loads the data once signed in, keeps it live, and shows API errors as a toast. */
export function DataGate({ children }: { children: ReactNode }) {
  const status = useAppStore((s) => s.status)
  const load = useAppStore((s) => s.load)
  const logout = useAuthStore((s) => s.logout)

  useEffect(() => {
    void load()
  }, [load])
  useRealtime(status === 'ready')

  if (status === 'idle' || status === 'loading') {
    return (
      <div className="flex h-full items-center justify-center text-ink-soft">
        <LoaderCircle className="mr-2 size-5 animate-spin" /> Chargement…
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
        <CircleAlert className="size-8 text-red-500" />
        <p className="font-semibold">Impossible de charger les données.</p>
        <p className="text-sm text-ink-soft">{useAppStore.getState().error}</p>
        <div className="flex gap-2">
          <Button onClick={() => void load()}>Réessayer</Button>
          <Button variant="secondary" onClick={logout}>
            Se déconnecter
          </Button>
        </div>
      </div>
    )
  }

  return (
    <>
      {children}
      <ErrorToast />
    </>
  )
}

function ErrorToast() {
  const error = useAppStore((s) => s.error)
  const dismiss = useAppStore((s) => s.dismissError)

  useEffect(() => {
    if (!error) return
    const t = setTimeout(dismiss, 6000)
    return () => clearTimeout(t)
  }, [error, dismiss])

  if (!error) return null
  return (
    <div role="alert" className="fixed right-4 bottom-above-tabs z-50 flex max-w-sm items-start gap-2 rounded-xl border border-red-200 bg-white px-4 py-3 text-sm shadow-lg sm:bottom-4">
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-red-500" />
      <span className="flex-1">{error}</span>
      <button type="button" aria-label="Fermer" onClick={dismiss} className="text-ink-soft hover:text-ink">
        <X className="size-4" />
      </button>
    </div>
  )
}
