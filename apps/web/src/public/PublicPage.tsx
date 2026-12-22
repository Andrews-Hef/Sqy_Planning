import type { PublicPage as PublicPageData } from '@rassemble/shared'
import { LoaderCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { api } from '../lib/api'
import { useAuthStore } from '../store/useAuthStore'
import { PublicPageView } from './PublicPageView'

/** /bienvenue: readable without signing in, once an admin has turned it on in Settings. */
export function PublicPage() {
  const signedIn = useAuthStore((s) => !!s.session)
  const [page, setPage] = useState<PublicPageData | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    api.publicPage.get().then(setPage, (err: Error) => setError(err.message))
  }, [attempt])

  const name = page?.enabled ? page.name : ''
  useEffect(() => {
    if (!name) return
    const previous = document.title
    document.title = name
    return () => {
      document.title = previous
    }
  }, [name])

  const retry = () => {
    setError('')
    setAttempt((n) => n + 1)
  }

  return (
    <main className="min-h-full bg-linear-to-br from-amber-50 via-canvas to-sky-50 px-4 py-10 sm:py-16">
      {page?.enabled ? (
        <PublicPageView page={page} signedIn={signedIn} />
      ) : (
        <div className="mx-auto max-w-sm rounded-2xl border border-line bg-white p-6 text-center shadow-sm">
          {error ? (
            <div role="alert" className="space-y-3">
              <h1 className="font-semibold">La page n’a pas pu être chargée</h1>
              <p className="text-sm text-ink-soft">{error}</p>
              <Button onClick={retry}>Réessayer</Button>
            </div>
          ) : page ? (
            <div className="space-y-3">
              <h1 className="font-semibold">Cette page n’est pas disponible</h1>
              <Link to="/" className="inline-block text-sm font-semibold text-(--accent) hover:underline">
                {signedIn ? 'Ouvrir mon espace' : 'Aller à la connexion'}
              </Link>
            </div>
          ) : (
            <p role="status" className="flex items-center justify-center py-2 text-ink-soft">
              <LoaderCircle className="mr-2 size-5 animate-spin" /> Chargement…
            </p>
          )}
        </div>
      )}
    </main>
  )
}
