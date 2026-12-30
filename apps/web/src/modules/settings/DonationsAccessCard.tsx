import { UserMinus, UserPlus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Avatar } from '../../components/ui/Avatar'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Select } from '../../components/ui/Field'
import { fullName } from '../../lib/format'
import { useSave } from '../../lib/useSave'
import { useAppStore, usePeopleById } from '../../store/useAppStore'

/** The accounts that see the gifts: chosen one by one, admins included. */
export function DonationsAccessCard() {
  const accounts = useAppStore((s) => s.accounts)
  const setDonationsAccess = useAppStore((s) => s.setDonationsAccess)
  const peopleById = usePeopleById()
  const [candidate, setCandidate] = useState('')
  const { error, saving, save } = useSave()

  const label = (personId: string) => {
    const person = peopleById.get(personId)
    return person ? fullName(person) : 'Fiche supprimée'
  }
  const sorted = [...accounts].sort((a, b) => label(a.personId).localeCompare(label(b.personId), 'fr'))
  const allowed = sorted.filter((a) => a.seesDonations)
  const others = sorted.filter((a) => !a.seesDonations)

  const add = (e: FormEvent) => {
    e.preventDefault()
    void save(async () => {
      await setDonationsAccess(candidate, true)
      setCandidate('')
    })
  }

  return (
    <Card>
      <CardHeader title="Accès aux dons" subtitle="Seules ces personnes voient qui a donné et combien. Un super-administrateur n’y a pas accès d’office. Chacun voit toujours ses propres dons." />
      <div className="space-y-4 p-5">
        {allowed.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-ink-soft">Personne ne voit les dons pour l’instant.</p>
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
                  <Button variant="ghost" size="sm" disabled={saving} onClick={() => void save(() => setDonationsAccess(a.id, false))} aria-label={`Retirer l’accès aux dons à ${label(a.personId)}`}>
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
