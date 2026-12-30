import { CircleAlert } from 'lucide-react'
import { useEffect, useState, type ComponentType } from 'react'
import { Button } from '../components/ui/Button'
import { Loading } from '../components/ui/Loading'
import { loadAdminRoutes } from './loadAdminRoutes'

/** The back office once downloaded, kept for the next time it is opened. */
let downloaded: ComponentType | undefined

/** Back office, downloaded the first time it is needed. Not with `lazy`: React keeps its loading screen for 300 ms at least. */
export function AdminArea() {
  const [Routes, setRoutes] = useState(() => downloaded)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (downloaded) return
    let current = true
    loadAdminRoutes().then(
      (file) => {
        downloaded = file.default
        if (current) setRoutes(() => file.default)
      },
      // No connection, or a new version has replaced the file.
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [])

  if (Routes) return <Routes />
  if (!failed) return <Loading />
  return (
    <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
      <CircleAlert className="size-8 text-red-500" aria-hidden />
      <h1 className="font-semibold">Cette partie de l’application n’a pas pu être chargée.</h1>
      <p className="text-sm text-ink-soft">Vérifiez votre connexion, puis rechargez la page.</p>
      <Button onClick={() => window.location.reload()}>Recharger</Button>
    </div>
  )
}
