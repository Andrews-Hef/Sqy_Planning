import { useEffect, useState, type ReactNode } from 'react'
import { Logo } from '../components/layout/Sidebar'
import { api } from '../lib/api'
import { churchLabel } from '../lib/format'

/** Frame of the screens shown before signing in, under the church's name. */
export function AuthScreen({ children }: { children: ReactNode }) {
  const [church, setChurch] = useState('')

  // Purely cosmetic, so errors are ignored.
  useEffect(() => {
    api.organization.getPublic().then((o) => setChurch(churchLabel(o)), () => {})
  }, [])

  return (
    <div className="flex min-h-full items-center justify-center accent-page px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-1">
          <Logo />
          {church && <p className="max-w-full text-center text-sm text-ink-soft">{church}</p>}
        </div>
        {children}
      </div>
    </div>
  )
}
