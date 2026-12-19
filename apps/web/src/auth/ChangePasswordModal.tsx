import { Check } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '../components/ui/Button'
import { Field, Input } from '../components/ui/Field'
import { Modal } from '../components/ui/Modal'
import { api } from '../lib/api'
import { useAuthStore } from '../store/useAuthStore'
import { MIN_PASSWORD_LENGTH } from './InvitationPage'

/** Change one's own password. Other devices are signed out; this one stays signed in. */
export function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const email = useAuthStore((s) => s.session?.user.email ?? '')
  const setSession = useAuthStore((s) => s.setSession)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  const close = () => {
    setCurrent('')
    setNext('')
    setConfirm('')
    setError('')
    setDone(false)
    onClose()
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (next.length < MIN_PASSWORD_LENGTH) return setError(`Le nouveau mot de passe doit faire au moins ${MIN_PASSWORD_LENGTH} caractères.`)
    if (next !== confirm) return setError('Les deux mots de passe ne correspondent pas.')
    setError('')
    setBusy(true)
    try {
      setSession(await api.auth.changePassword(current, next))
      setDone(true)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={close} title="Changer mon mot de passe">
      {done ? (
        <div className="space-y-4 text-sm">
          <p className="flex items-center gap-2 font-semibold text-green-700">
            <Check className="size-4" /> Mot de passe modifié.
          </p>
          <p className="text-ink-soft">Vos autres appareils devront se reconnecter.</p>
          <div className="flex justify-end">
            <Button onClick={close}>Fermer</Button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <input type="email" autoComplete="username" value={email} readOnly hidden />
          <Field label="Mot de passe actuel">
            <Input type="password" autoComplete="current-password" required autoFocus value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
          <Field label={`Nouveau mot de passe (${MIN_PASSWORD_LENGTH} caractères minimum)`}>
            <Input type="password" autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)} />
          </Field>
          <Field label="Confirmer le nouveau mot de passe">
            <Input type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </Field>
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={close}>
              Annuler
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
