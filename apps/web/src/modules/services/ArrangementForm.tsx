import type { Arrangement } from '@rassemble/shared'
import { useId, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Textarea } from '../../components/ui/Field'

type ArrangementInput = Omit<Arrangement, 'id'>

/** `initial` is the arrangement to edit, or nothing for a new one. The link is checked by the API only, whose message is shown here. */
export function ArrangementForm({ initial, onSave, onCancel }: { initial?: Arrangement; onSave: (input: ArrangementInput) => Promise<void>; onCancel: () => void }) {
  const [draft, setDraft] = useState({ name: '', key: '', link: '', chart: '', ...initial, tempo: String(initial?.tempo ?? '') })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const hintId = useId()
  const set = (patch: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...patch }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!draft.name.trim()) return setError('Le nom de l’arrangement est obligatoire.')
    const tempo = draft.tempo.trim() ? Number(draft.tempo) : undefined
    if (tempo !== undefined && !(Number.isInteger(tempo) && tempo >= 20 && tempo <= 400)) return setError('Le tempo est un nombre entier entre 20 et 400.')
    setError('')
    setSaving(true)
    try {
      await onSave({ name: draft.name.trim(), key: draft.key.trim(), tempo, link: draft.link.trim(), chart: draft.chart })
    } catch (err) {
      setError((err as Error).message)
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-line p-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="Nom" className="sm:col-span-2">
          <Input autoFocus value={draft.name} onChange={(e) => set({ name: e.target.value })} maxLength={80} placeholder="Acoustique, Version courte…" required />
        </Field>
        <Field label="Tonalité">
          <Input value={draft.key} onChange={(e) => set({ key: e.target.value })} maxLength={20} placeholder="Sol, Mi♭, F#m…" />
        </Field>
        <Field label="Tempo (bpm)">
          <Input value={draft.tempo} onChange={(e) => set({ tempo: e.target.value })} type="number" min={20} max={400} />
        </Field>
      </div>
      <Field label="Lien (vidéo, partition, enregistrement)">
        <Input type="url" value={draft.link} onChange={(e) => set({ link: e.target.value })} maxLength={500} placeholder="https://…" />
      </Field>
      <div>
        <Field label="Grille d’accords (facultatif)">
          <Textarea value={draft.chart} onChange={(e) => set({ chart: e.target.value })} maxLength={20_000} rows={10} wrap="off" spellCheck={false} className="font-mono" aria-describedby={hintId} />
        </Field>
        <p id={hintId} className="mt-1 text-xs text-ink-soft">
          Écrivez-la dans la tonalité indiquée plus haut : les accords seuls sur leur ligne, au-dessus des paroles, ou entre crochets dans le texte ([Sol]). Le reste n’est jamais transposé.
        </p>
      </div>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>{initial ? 'Enregistrer' : 'Ajouter'}</Button>
      </div>
    </form>
  )
}
