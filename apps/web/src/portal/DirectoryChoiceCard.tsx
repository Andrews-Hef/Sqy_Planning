import type { Directory, DirectoryChoices, Person } from '@rassemble/shared'
import { useState, type FormEvent } from 'react'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ChoiceLine } from '../components/ui/ChoiceLine'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { Modal } from '../components/ui/Modal'
import { api } from '../lib/api'
import { formatDayMonth } from '../lib/format'
import { useSave } from '../lib/useSave'
import { useAppStore } from '../store/useAppStore'

const NOTHING: DirectoryChoices = { showPhone: false, showEmail: false, showCity: false, showBirthday: false }

const DETAILS: { key: keyof DirectoryChoices; label: string; value: (me: Person) => string | undefined }[] = [
  { key: 'showPhone', label: 'Téléphone', value: (me) => me.phone },
  { key: 'showEmail', label: 'E-mail', value: (me) => me.email },
  { key: 'showCity', label: 'Ville', value: (me) => me.city },
  { key: 'showBirthday', label: 'Anniversaire, sans l’année', value: (me) => me.birthdate && formatDayMonth(me.birthdate) },
]

interface Props {
  directory: Directory
  onChange: (directory: Directory) => void
}

/** Whether I appear in the directory, and with what. Nobody else can decide it, not even an admin. */
export function DirectoryChoiceCard({ directory: { mine, minor }, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const shown = mine ? DETAILS.filter((d) => mine[d.key]).map((d) => d.label.toLowerCase()) : []

  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="font-semibold">{mine && !minor ? 'Vous y figurez' : 'Vous n’y figurez pas'}</h2>
        <p className="mt-0.5 text-sm text-ink-soft" role="status">
          {minor ? 'L’annuaire est réservé aux personnes majeures.' : !mine ? 'Personne ne vous y voit tant que vous ne l’avez pas choisi.' : `Les membres voient votre nom${shown.length ? ` et : ${shown.join(' ; ')}` : ' seulement'}.`}
        </p>
      </div>
      {!minor && (
        <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
          {mine ? 'Modifier' : 'Choisir'}
        </Button>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Ma présence dans l’annuaire">
        <ChoiceForm mine={mine} onClose={() => setOpen(false)} onChange={onChange} />
      </Modal>
    </Card>
  )
}

function ChoiceForm({ mine, onClose, onChange }: { mine: DirectoryChoices | null; onClose: () => void; onChange: (directory: Directory) => void }) {
  const me = useAppStore((s) => s.people.find((p) => p.id === s.currentUserId))
  const [listed, setListed] = useState(!!mine)
  const [choices, setChoices] = useState(mine ?? NOTHING)
  const { error, saving, save } = useSave()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (await save(async () => onChange(await api.directory.choose({ listed, ...choices })))) onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4 text-sm">
      <p className="text-ink-soft">Toutes les personnes qui ont un compte peuvent lire l’annuaire. Vous pouvez en sortir à tout moment.</p>
      <ChoiceLine label="Figurer dans l’annuaire" hint="Avec votre prénom et votre nom." checked={listed} onChange={setListed} />
      <fieldset disabled={!listed} className="space-y-3 border-t border-line pt-4 disabled:opacity-50">
        <legend className="sr-only">Ce que je montre</legend>
        {DETAILS.map(({ key, label, value }) => (
          <ChoiceLine key={key} label={label} hint={(me && value(me)) || 'Pas renseigné sur votre fiche : rien ne s’affichera.'} checked={choices[key]} onChange={(on) => setChoices({ ...choices, [key]: on })} />
        ))}
      </fieldset>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          Enregistrer
        </Button>
      </div>
    </form>
  )
}
