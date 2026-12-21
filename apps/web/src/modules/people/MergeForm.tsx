import type { MergePreview, Person } from '@rassemble/shared'
import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { api } from '../../lib/api'
import { fullName } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { MergeFieldChoice } from './MergeFieldChoice'
import { MergeSummary } from './MergeSummary'
import { defaultChoices, differences } from './mergeUtils'

interface Props {
  kept: Person
  absorbed: Person
  onBack: () => void
  onDone: () => void
}

/** Compares two fiches field by field, shows what will be attached, then merges. */
export function MergeForm({ kept, absorbed, onBack, onDone }: Props) {
  const mergePeople = useAppStore((s) => s.mergePeople)
  const [choices, setChoices] = useState(() => defaultChoices(kept, absorbed))
  const [preview, setPreview] = useState<MergePreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    api.people.mergePreview(kept.id, absorbed.id).then(
      (p) => current && setPreview(p),
      (err: Error) => current && setError(err.message),
    )
    return () => {
      current = false
    }
  }, [kept.id, absorbed.id])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!confirm(`Fusionner les deux fiches ? Celle de ${fullName(absorbed)} (l’autre fiche) sera supprimée. Cette action est irréversible.`)) return
    setBusy(true)
    setError('')
    try {
      await mergePeople(kept.id, { absorbedId: absorbed.id, choices })
      onDone()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const fields = differences(kept, absorbed)

  return (
    <form onSubmit={submit} className="space-y-5">
      <section className="space-y-4" aria-labelledby="fusion-champs">
        <h3 id="fusion-champs" className="font-semibold">
          Valeurs à garder
        </h3>
        {fields.length === 0 && <p className="text-sm text-ink-soft">Les deux fiches contiennent les mêmes informations.</p>}
        {fields.map((c) => (
          <MergeFieldChoice key={c.field} comparison={c} value={choices[c.field]} onChange={(value) => setChoices((prev) => ({ ...prev, [c.field]: value }))} />
        ))}
      </section>

      <section className="space-y-3" aria-labelledby="fusion-apercu">
        <h3 id="fusion-apercu" className="font-semibold">
          Ce que l’autre fiche apporte
        </h3>
        {preview ? <MergeSummary preview={preview} /> : !error && <p className="text-sm text-ink-soft">Calcul en cours…</p>}
        <p className="text-sm font-semibold">L’autre fiche sera supprimée. La fusion est irréversible.</p>
      </section>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onBack} disabled={busy}>
          Choisir une autre fiche
        </Button>
        <Button type="submit" variant="danger" disabled={busy || !preview || preview.blockers.length > 0}>
          {busy ? 'Fusion en cours…' : 'Fusionner'}
        </Button>
      </div>
    </form>
  )
}
