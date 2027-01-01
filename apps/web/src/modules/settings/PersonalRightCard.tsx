import { UserMinus, UserPlus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import type { Account } from '@rassemble/shared'
import { Avatar } from '../../components/ui/Avatar'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Select } from '../../components/ui/Field'
import { fullName } from '../../lib/format'
import { useSave } from '../../lib/useSave'
import { useAppStore, usePeopleById } from '../../store/useAppStore'

interface Props {
  title: string
  subtitle: string
  /** Said when no account has the right. */
  nobody: string
  /** After « Retirer », for a screen reader. */
  accessName: string
  has: (account: Account) => boolean | undefined
  onSet: (accountId: string, given: boolean) => Promise<void>
}

/** A right given to accounts one by one, admins included. */
function PersonalRightCard({ title, subtitle, nobody, accessName, has, onSet }: Props) {
  const accounts = useAppStore((s) => s.accounts)
  const peopleById = usePeopleById()
  const [candidate, setCandidate] = useState('')
  const { error, saving, save } = useSave()

  const label = (personId: string) => {
    const person = peopleById.get(personId)
    return person ? fullName(person) : 'Fiche supprimée'
  }
  const sorted = [...accounts].sort((a, b) => label(a.personId).localeCompare(label(b.personId), 'fr'))
  const allowed = sorted.filter(has)
  const others = sorted.filter((a) => !has(a))

  const add = (e: FormEvent) => {
    e.preventDefault()
    void save(async () => {
      await onSet(candidate, true)
      setCandidate('')
    })
  }

  return (
    <Card>
      <CardHeader title={title} subtitle={subtitle} />
      <div className="space-y-4 p-5">
        {allowed.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-ink-soft">{nobody}</p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {allowed.map((a) => {
              const person = peopleById.get(a.personId)
              return (
                <li key={a.id} className="flex items-center gap-3 px-3 py-2.5">
                  {person && <Avatar person={person} size="sm" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{label(a.personId)}</p>
                    <p className="text-xs text-ink-soft">{a.role === 'admin' ? 'Super-administrateur' : 'Membre'}</p>
                  </div>
                  <Button variant="ghost" size="sm" disabled={saving} onClick={() => void save(() => onSet(a.id, false))} aria-label={`Retirer ${accessName} à ${label(a.personId)}`}>
                    <UserMinus className="size-4" /> Retirer
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
        <form onSubmit={add} className="flex flex-wrap items-end gap-2">
          <Field label="Donner l’accès" className="min-w-60 flex-1">
            <Select value={candidate} onChange={(e) => setCandidate(e.target.value)} disabled={others.length === 0}>
              <option value="">Choisir un compte…</option>
              {others.map((a) => (
                <option key={a.id} value={a.id}>
                  {label(a.personId)} · {a.email}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit" disabled={!candidate || saving}>
            <UserPlus className="size-4" /> Donner l’accès
          </Button>
        </form>
        {error && <ErrorMessage>{error}</ErrorMessage>}
      </div>
    </Card>
  )
}

export function DonationsAccessCard() {
  return (
    <PersonalRightCard
      title="Accès aux dons"
      subtitle="Seules ces personnes voient qui a donné et combien. Un super-administrateur n’y a pas accès d’office. Chacun voit toujours ses propres dons."
      nobody="Personne ne voit les dons pour l’instant."
      accessName="l’accès aux dons"
      has={(a) => a.seesDonations}
      onSet={useAppStore((s) => s.setDonationsAccess)}
    />
  )
}

export function PastoralAccessCard() {
  return (
    <PersonalRightCard
      title="Accès au suivi pastoral"
      subtitle="Seules ces personnes lisent et écrivent les notes de suivi pastoral. Un super-administrateur n’y a pas accès d’office, et personne ne lit les notes qui parlent de lui."
      nobody="Personne ne lit les notes de suivi pastoral pour l’instant."
      accessName="l’accès au suivi pastoral"
      has={(a) => a.seesPastoral}
      onSet={useAppStore((s) => s.setPastoralAccess)}
    />
  )
}
