import { LogIn } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { Field, Input } from '../components/ui/Field'
import { api } from '../lib/api'
import { useAuthStore } from '../store/useAuthStore'
import { AuthScreen } from './AuthScreen'

export function LoginPage() {
  const login = useAuthStore((s) => s.login)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [publicPage, setPublicPage] = useState(false)
  const [signUp, setSignUp] = useState(false)

  // Only decide which links to offer: errors are ignored.
  useEffect(() => {
    api.publicPage.get().then((p) => setPublicPage(p.enabled), () => {})
    api.accountRequests.settings().then((s) => setSignUp(s.enabled), () => {})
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
    <AuthScreen>
      <form onSubmit={submit} className="space-y-4 rounded-3xl bg-white p-6 shadow-clay">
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
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <Button type="submit" className="w-full" disabled={busy}>
          <LogIn className="size-4" /> {busy ? 'Connexion…' : 'Se connecter'}
        </Button>
      </form>
      {signUp && (
        <p className="mt-4 text-center text-sm">
          <Link to="/inscription" className="font-semibold text-(--accent) hover:underline">
            Demander un compte
          </Link>
        </p>
      )}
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
    </AuthScreen>
  )
}
