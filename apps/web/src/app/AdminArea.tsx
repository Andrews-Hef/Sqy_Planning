import { CircleAlert } from 'lucide-react'
import { Component, lazy, Suspense, type ReactNode } from 'react'
import { Button } from '../components/ui/Button'
import { Loading } from '../components/ui/Loading'
import { loadAdminRoutes, LoadError } from './loadAdminRoutes'

const AdminRoutes = lazy(loadAdminRoutes)

/** Back office, downloaded the first time it is needed. */
export function AdminArea() {
  return (
    <LoadBoundary>
      <Suspense fallback={<Loading />}>
        <AdminRoutes />
      </Suspense>
    </LoadBoundary>
  )
}

/** The file can't be downloaded: no connection, or a new version has replaced it. Any other error goes through. */
class LoadBoundary extends Component<{ children: ReactNode }, { error?: unknown }> {
  state: { error?: unknown } = {}

  static getDerivedStateFromError(error: unknown) {
    return { error }
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    if (!(error instanceof LoadError)) throw error
    return (
      <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
        <CircleAlert className="size-8 text-red-500" aria-hidden />
        <h1 className="font-semibold">Cette partie de l’application n’a pas pu être chargée.</h1>
        <p className="text-sm text-ink-soft">Vérifiez votre connexion, puis rechargez la page.</p>
        <Button onClick={() => window.location.reload()}>Recharger</Button>
      </div>
    )
  }
}
