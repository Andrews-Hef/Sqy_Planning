import type { InvitationInfo } from '@rassemble/shared'
import { CircleAlert, KeyRound, LoaderCircle } from 'lucide-react'
import { useEffect, useState, type CSSProperties, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Logo } from '../components/layout/Sidebar'
import { Button } from '../components/ui/Button'
import { Field, Input } from '../components/ui/Field'
import { api } from '../lib/api'
import { useAppStore } from '../store/useAppStore'
import { useAuthStore } from '../store/useAuthStore'

export const MIN_PASSWORD_LENGTH = 8

/** Page opened from an invitation or reset link: choose a password, then you're signed in. */
export function InvitationPage() {
  const { token = '' } = useParams()
  const navigate = useNavigate()
  const setSession = useAuthStore((s) => s.setSession)
  const clear = useAppStore((s) => s.clear)
  const [info, setInfo] = useState<InvitationInfo | null>(null)
  const [loadError, setLoadError] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.auth.linkInfo(token).then(setInfo, (err: Error) => setLoadError(err.message))
  }, [token])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (password.length < MIN_PASSWORD_LENGTH) return setError(`Au moins ${MIN_PASSWORD_LENGTH} caractères.`)
    if (password !== confirm) return setError('Les deux mots de passe ne correspondent pas.')
    setError('')
    setBusy(true)
    try {
      const res = await api.auth.acceptLink(token, password)
      clear() // someone else may have been signed in on this browser
      setSession(res)
      navigate(res.user.role === 'admin' ? '/' : '/portal', { replace: true })
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <div
      className="flex min-h-full items-center justify-center bg-linear-to-br from-amber-50 via-canvas to-sky-50 px-4 py-10"
      style={{ '--accent': '#2563eb' } as CSSProperties}
    >
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <Logo />
        </div>
        <div className="rounded-2xl border border-line bg-white p-6 shadow-sm">
          {loadError ? (
            <div className="space-y-3 text-center">
              <CircleAlert className="mx-auto size-8 text-red-500" />
              <p className="font-semibold">Lien invalide ou expiré</p>
              <p className="text-sm text-ink-soft">{loadError}</p>
              <Link to="/" className="inline-block text-sm font-semibold text-(--accent) hover:underline">
                Aller à la connexion
              </Link>
            </div>
          ) : !info ? (
            <div className="flex items-center justify-center py-6 text-ink-soft">
              <LoaderCircle className="mr-2 size-5 animate-spin" /> Vérification du lien…
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <div>
                <h1 className="text-xl font-bold">{info.kind === 'invite' ? `Bienvenue ${info.firstName} !` : 'Nouveau mot de passe'}</h1>
                <p className="text-sm text-ink-soft">
                  {info.kind === 'invite' ? 'Choisissez votre mot de passe pour accéder à votre espace.' : 'Choisissez un nouveau mot de passe.'} Votre
                  identifiant : <b className="break-all text-ink">{info.email}</b>
                </p>
              </div>
              {/* Lets password managers save the login with the right username. */}
              <input type="email" autoComplete="username" value={info.email} readOnly hidden />
              <Field label={`Mot de passe (${MIN_PASSWORD_LENGTH} caractères minimum)`}>
                <Input type="password" autoComplete="new-password" autoFocus required value={password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
              <Field label="Confirmer le mot de passe">
                <Input type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              </Field>
              {error && (
                <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </p>
              )}
              <Button type="submit" className="w-full" disabled={busy}>
                <KeyRound className="size-4" /> {busy ? 'Enregistrement…' : 'Enregistrer et me connecter'}
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
