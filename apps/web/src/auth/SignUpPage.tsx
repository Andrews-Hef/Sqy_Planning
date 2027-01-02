import { CircleCheck, LoaderCircle, Send } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { Field, Input, Textarea } from '../components/ui/Field'
import { api } from '../lib/api'
import { usePageTitle } from '../lib/pageTitle'
import { AuthScreen } from './AuthScreen'
import { MIN_PASSWORD_LENGTH } from './password'
import { EMPTY_SIGN_UP, signUpErrors, type SignUpDraft } from './signUp'

type State = 'loading' | 'closed' | 'open' | 'sent' | { error: string }

/** /inscription: someone without an account asks for one, once an admin has allowed it in Settings. */
export function SignUpPage() {
  const [state, setState] = useState<State>('loading')
  const [attempt, setAttempt] = useState(0)
  usePageTitle('Demander un compte')

  useEffect(() => {
    api.accountRequests.settings().then((s) => setState(s.enabled ? 'open' : 'closed'), (err: Error) => setState({ error: err.message }))
  }, [attempt])

  const retry = () => {
    setState('loading')
    setAttempt((n) => n + 1)
  }

  return (
    <AuthScreen>
      <div className="rounded-3xl bg-white p-6 shadow-clay">
        {state === 'open' ? (
          <SignUpForm onSent={() => setState('sent')} />
        ) : state === 'loading' ? (
          <p role="status" className="flex items-center justify-center py-2 text-ink-soft">
            <LoaderCircle className="mr-2 size-5 animate-spin" aria-hidden /> Chargement…
          </p>
        ) : state === 'closed' ? (
          <h1 className="text-center font-semibold">Cette page n’est pas disponible</h1>
        ) : state === 'sent' ? (
          <Sent />
        ) : (
          <div role="alert" className="space-y-3 text-center">
            <h1 className="font-semibold">La page n’a pas pu être chargée</h1>
            <p className="text-sm text-ink-soft">{state.error}</p>
            <Button onClick={retry}>Réessayer</Button>
          </div>
        )}
      </div>
      <p className="mt-4 text-center text-sm">
        <Link to="/" className="font-semibold text-(--accent) hover:underline">
          Aller à la connexion
        </Link>
      </p>
    </AuthScreen>
  )
}

/** The same words whatever is known of the address. */
function Sent() {
  return (
    <div role="status" className="space-y-3">
      <CircleCheck className="size-8 text-green-600" aria-hidden />
      <h1 className="text-xl font-bold">Votre demande est envoyée</h1>
      <p className="text-sm">Un responsable doit la valider avant votre première connexion.</p>
      <p className="text-sm text-ink-soft">L’application n’envoie pas d’e-mail : c’est un responsable qui vous préviendra.</p>
      <p className="text-sm text-ink-soft">Si cette adresse avait déjà un compte ou une demande, rien n’y a changé, pas même le mot de passe.</p>
    </div>
  )
}

function SignUpForm({ onSent }: { onSent: () => void }) {
  const [draft, setDraft] = useState(EMPTY_SIGN_UP)
  const [errors, setErrors] = useState<ReturnType<typeof signUpErrors>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  /** The same until something is changed: sent again after an interruption, it stays one request. */
  const id = useRef<string>(undefined)

  const set = (key: keyof SignUpDraft) => (e: { target: { value: string } }) => {
    id.current = undefined
    setDraft((d) => ({ ...d, [key]: e.target.value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const wrong = signUpErrors(draft)
    setErrors(wrong)
    setError('')
    const [first] = Object.keys(wrong)
    if (first) {
      // On a phone, it is far above the button.
      const field = e.currentTarget.elements.namedItem(first)
      if (field instanceof HTMLElement) field.focus()
      return
    }
    const { confirm: _confirm, ...request } = draft
    setBusy(true)
    try {
      await api.accountRequests.send({ ...request, id: (id.current ??= crypto.randomUUID()) })
      onSent()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Demander un compte</h1>
        <p className="text-sm text-ink-soft">Un responsable lira votre demande avant d’ouvrir votre accès.</p>
      </div>
      <Field label="Prénom" error={errors.firstName}>
        <Input name="firstName" autoComplete="given-name" required maxLength={80} value={draft.firstName} onChange={set('firstName')} />
      </Field>
      <Field label="Nom" error={errors.lastName}>
        <Input name="lastName" autoComplete="family-name" required maxLength={80} value={draft.lastName} onChange={set('lastName')} />
      </Field>
      <Field label="E-mail" error={errors.email}>
        <Input name="email" type="email" autoComplete="username" required maxLength={200} value={draft.email} onChange={set('email')} />
      </Field>
      <Field label="Téléphone (facultatif)" error={errors.phone}>
        <Input name="phone" type="tel" autoComplete="tel" maxLength={40} value={draft.phone} onChange={set('phone')} />
      </Field>
      <Field label={`Mot de passe (${MIN_PASSWORD_LENGTH} caractères minimum)`} error={errors.password}>
        <Input name="password" type="password" autoComplete="new-password" required maxLength={200} value={draft.password} onChange={set('password')} />
      </Field>
      <Field label="Confirmer le mot de passe" error={errors.confirm}>
        <Input name="confirm" type="password" autoComplete="new-password" required maxLength={200} value={draft.confirm} onChange={set('confirm')} />
      </Field>
      <Field label="Comment nous connaissez-vous ? (facultatif)">
        <Textarea name="message" rows={3} maxLength={500} value={draft.message} onChange={set('message')} />
      </Field>
      <p className="text-xs text-ink-soft">
        Seuls les administrateurs lisent votre demande. Si elle est acceptée, ces informations servent à créer votre compte et votre fiche, et votre nom devient visible des autres
        membres. Si elle est refusée, elles sont effacées.
      </p>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Button type="submit" className="w-full" disabled={busy}>
        <Send className="size-4" aria-hidden /> {busy ? 'Envoi…' : 'Envoyer ma demande'}
      </Button>
    </form>
  )
}
