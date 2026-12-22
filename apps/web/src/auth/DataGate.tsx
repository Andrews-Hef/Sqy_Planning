import { CircleAlert, LoaderCircle, WifiOff, X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { Button } from '../components/ui/Button'
import { cn } from '../lib/format'
import { useRealtime } from '../lib/realtime'
import { useReconnect } from '../lib/reconnect'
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
  const interrupted = useReconnect()
  // Reopened once the API answers again, with the current token.
  useRealtime(status === 'ready' && !interrupted)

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
        <p className="text-sm text-ink-soft">
          {useAppStore.getState().error}
          {interrupted && ' Nouvel essai automatique dans quelques instants.'}
        </p>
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
      <div className="fixed right-4 bottom-above-tabs left-4 z-50 flex max-w-sm flex-col gap-2 sm:bottom-4 sm:left-auto">
        {interrupted && <InterruptedNotice />}
        <ErrorToast />
      </div>
    </>
  )
}

const NOTICE = 'flex items-start gap-2 rounded-xl border bg-white px-4 py-3 text-sm shadow-lg'

function InterruptedNotice() {
  return (
    <div role="status" className={cn(NOTICE, 'border-line')}>
      <WifiOff className="mt-0.5 size-4 shrink-0 text-ink-soft" />
      <span className="flex-1">Connexion interrompue. Nouvelle tentative automatique…</span>
    </div>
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
    <div role="alert" className={cn(NOTICE, 'border-red-200')}>
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-red-500" />
      <span className="flex-1">{error}</span>
      <button type="button" aria-label="Fermer" onClick={dismiss} className="text-ink-soft hover:text-ink">
        <X className="size-4" />
      </button>
    </div>
  )
}
