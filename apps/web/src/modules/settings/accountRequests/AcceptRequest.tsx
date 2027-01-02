import type { AccountRequest, Person } from '@rassemble/shared'
import { Mail, TriangleAlert } from 'lucide-react'
import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { ErrorMessage } from '../../../components/ui/ErrorMessage'
import { PeoplePicker } from '../../../components/ui/PeoplePicker'
import { fullName } from '../../../lib/format'
import { useSave } from '../../../lib/useSave'
import { useAppStore } from '../../../store/useAppStore'
import { seen, similarPeople } from './accountRequestUtils'

const NEW = 'new'

/** Creates the account, for a new fiche or an existing one. Nothing is chosen beforehand, however much a fiche looks like the request. */
export function AcceptRequest({ request, onClose }: { request: AccountRequest; onClose: () => void }) {
  const people = useAppStore((s) => s.people)
  const accounts = useAppStore((s) => s.accounts)
  const accept = useAppStore((s) => s.acceptAccountRequest)
  const [choice, setChoice] = useState('')
  const [other, setOther] = useState<string>()
  const [picking, setPicking] = useState(false)
  const [linked, setLinked] = useState<string>()
  const { error, saving, save, renew } = useSave()

  const withAccount = useMemo(() => accounts.map((a) => a.personId), [accounts])
  const similar = useMemo(() => similarPeople(request, people), [request, people])
  const offered = similar.filter((s) => !withAccount.includes(s.person.id))
  const taken = similar.filter((s) => withAccount.includes(s.person.id))
  const picked = people.find((p) => p.id === other && !offered.some((s) => s.person.id === p.id))
  const person = people.find((p) => p.id === choice)

  const choose = (value: string) => {
    setChoice(value)
    renew()
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!person && choice !== NEW) return
    await save(async (id) => setLinked((await accept(request.id, { personId: person?.id, previous: seen(request, person) }, id)).personId))
  }

  if (linked) return <Accepted request={request} personId={linked} onClose={onClose} />

  if (picking)
    return (
      <PeoplePicker
        single
        includeInactive
        excludeIds={withAccount}
        confirmLabel="Choisir"
        onCancel={() => setPicking(false)}
        onConfirm={([id]) => {
          setOther(id)
          choose(id)
          setPicking(false)
        }}
      />
    )

  return (
    <form onSubmit={submit} className="space-y-4 text-sm">
      <div className="text-ink-soft">
        <p className="break-all">{request.email}</p>
        {request.phone && <p className="wrap-anywhere">{request.phone}</p>}
        {request.message && <p className="mt-1 whitespace-pre-line wrap-anywhere">{request.message}</p>}
      </div>
      <fieldset className="space-y-2">
        <legend className="mb-2 font-semibold">À quelle fiche donner ce compte ?</legend>
        <Choice value={NEW} checked={choice === NEW} onChoose={choose} title="Créer une nouvelle fiche">
          Statut « Visiteur », avec le nom, l’e-mail et le téléphone de la demande. Le message n’est pas gardé.
        </Choice>
        {offered.map(({ person, same }) => (
          <PersonChoice key={person.id} person={person} checked={choice === person.id} onChoose={choose}>
            Même {same.join(', même ')}
          </PersonChoice>
        ))}
        {picked && <PersonChoice person={picked} checked={choice === picked.id} onChoose={choose} />}
      </fieldset>
      <Button variant="secondary" size="sm" onClick={() => setPicking(true)}>
        Choisir une autre fiche
      </Button>
      {taken.length > 0 && <p className="text-ink-soft">Déjà un compte, avec une autre adresse : {taken.map((s) => `${fullName(s.person)} (même ${s.same.join(', même ')})`).join(' ; ')}.</p>}
      {person && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-amber-800">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Aucun e-mail n’est vérifié. Assurez-vous que c’est bien {fullName(person)} qui a fait cette demande avant de relier sa fiche : ce compte en verra toutes les données.
          </span>
        </p>
      )}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving || (!person && choice !== NEW)}>
          {person ? 'Relier et créer le compte' : 'Créer le compte'}
        </Button>
      </div>
    </form>
  )
}

function Choice({ value, checked, onChoose, title, children }: { value: string; checked: boolean; onChoose: (value: string) => void; title: string; children?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-line px-3 py-2.5 has-checked:border-(--accent) has-checked:bg-(--accent)/5">
      <input type="radio" name="fiche" value={value} checked={checked} onChange={() => onChoose(value)} className="mt-0.5 size-4 shrink-0 accent-(--accent)" />
      <span className="min-w-0">
        <span className="block font-medium wrap-anywhere">{title}</span>
        {children && <span className="block text-xs wrap-anywhere text-ink-soft">{children}</span>}
      </span>
    </label>
  )
}

function PersonChoice({ person, checked, onChoose, children }: { person: Person; checked: boolean; onChoose: (id: string) => void; children?: ReactNode }) {
  return (
    <Choice value={person.id} checked={checked} onChoose={onChoose} title={`Relier à la fiche de ${fullName(person)}`}>
      {children && <span className="block font-medium">{children}</span>}
      {[person.email, person.phone].filter(Boolean).join(' · ') || 'Ni e-mail ni téléphone sur la fiche'}
    </Choice>
  )
}

function Accepted({ request, personId, onClose }: { request: AccountRequest; personId: string; onClose: () => void }) {
  const subject = 'Votre compte Rassemble est ouvert'
  const body = `Bonjour ${request.firstName},\n\nVotre compte est ouvert. Connectez-vous avec cette adresse e-mail et le mot de passe que vous avez choisi :\n${window.location.origin}\n\nÀ bientôt !`
  return (
    <div className="space-y-4 text-sm">
      <p role="status">
        <b>Le compte de {fullName(request)} est créé</b>, avec l’accès membre. L’application n’envoie pas d’e-mail : prévenez la personne vous-même.
      </p>
      <p>
        <a href={`mailto:${encodeURIComponent(request.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`} className="inline-flex items-center gap-1.5 font-semibold text-(--accent) hover:underline">
          <Mail className="size-4" aria-hidden /> Écrire depuis ma messagerie
        </a>
      </p>
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
        <Link to={`/people/${personId}`} className="font-semibold text-(--accent) hover:underline">
          Ouvrir la fiche
        </Link>
        <Button onClick={onClose}>Terminé</Button>
      </div>
    </div>
  )
}
