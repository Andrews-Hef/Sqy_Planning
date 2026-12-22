import { LogIn } from 'lucide-react'
import { useEffect, useState, type CSSProperties, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Logo } from '../components/layout/Sidebar'
import { Button } from '../components/ui/Button'
import { Field, Input } from '../components/ui/Field'
import { api } from '../lib/api'
import { churchLabel } from '../lib/format'
import { useAuthStore } from '../store/useAuthStore'

export function LoginPage() {
  const login = useAuthStore((s) => s.login)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [church, setChurch] = useState('')
  const [publicPage, setPublicPage] = useState(false)

  // Public endpoint: the church's name, before anyone signs in. Purely cosmetic, so errors are ignored.
  useEffect(() => {
    api.organization.getPublic().then((o) => setChurch(churchLabel(o)), () => {})
    api.publicPage.get().then((p) => setPublicPage(p.enabled), () => {})
  }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await login(email, password)
      // The router re-renders on the new session (admin → back office, member → portal).
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="flex min-h-full items-center justify-center bg-linear-to-br from-amber-50 via-canvas to-sky-50 px-4"
      style={{ '--accent': '#2563eb' } as CSSProperties}
    >
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-1">
          <Logo />
          {church && <p className="text-sm text-ink-soft">{church}</p>}
        </div>
        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-line bg-white p-6 shadow-sm">
          <div>
            <h1 className="text-xl font-bold">Connexion</h1>
            <p className="text-sm text-ink-soft">Accédez à votre espace communauté.</p>
          </div>
          <Field label="E-mail">
            <Input type="email" autoComplete="username" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Mot de passe">
            <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            <LogIn className="size-4" /> {busy ? 'Connexion…' : 'Se connecter'}
          </Button>
        </form>
        {publicPage && (
          <p className="mt-4 text-center text-sm">
            <Link to="/bienvenue" className="font-semibold text-(--accent) hover:underline">
              Découvrir l’église
            </Link>
          </p>
        )}
        {import.meta.env.DEV && (
          <p className="mt-4 text-center text-xs text-ink-soft">
            Démo : <b>julien.roux@exemple.fr</b> (admin) ou <b>sophie.martin@exemple.fr</b> (membre), mot de passe <b>rassemble</b>
          </p>
        )}
      </div>
    </div>
  )
}
