import type { ServicePreference } from '@rassemble/shared'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { CheckboxChips } from '../../components/ui/CheckboxChips'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input } from '../../components/ui/Field'
import { useOpenForm } from '../../lib/useOpenForm'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { MAX_PER_MONTH, MOMENTS, toPreference } from './proposalUtils'

const toDraft = (saved?: ServicePreference) => ({
  maxPerMonth: String(saved?.maxPerMonth ?? ''),
  serviceTypeIds: saved?.serviceTypeIds ?? [],
  moments: saved?.moments ?? [],
  withHousehold: saved?.withHousehold ?? false,
})
type Draft = ReturnType<typeof toDraft>
const toInput = (personId: string, d: Draft) => toPreference(personId, d.maxPerMonth, d.serviceTypeIds, d.moments, d.withHousehold)

/**
 * How often, where and when a volunteer wishes to serve. Used by members in their portal (their
 * own) and by admins on a person's page. Mount with a `key` for another person.
 */
export function ServicePreferences({ personId, intro }: { personId: string; intro?: string }) {
  const saved = useAppStore((s) => s.servicePreferences.find((p) => p.personId === personId))
  const serviceTypes = useAppStore((s) => s.serviceTypes)
  const saveServicePreference = useAppStore((s) => s.saveServicePreference)
  const [draft, setDraft] = useState(() => toDraft(saved))
  const [submitted, setSubmitted] = useState(false)
  const { error, saving, save } = useSave()

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }))
  const { changes, dirty, settle } = useOpenForm(toInput(personId, toDraft(saved)), toInput(personId, draft), (waiting) =>
    setDraft((d) => ({ ...toDraft(saved), ...Object.fromEntries(waiting.map((field) => [field, d[field as keyof Draft]])) })),
  )

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const done = await save(() => saveServicePreference(personId, changes))
    if (done) settle()
    setSubmitted(done)
  }

  return (
    <form onSubmit={submit} className="space-y-4 text-sm">
      {intro && <p className="text-ink-soft">{intro}</p>}
      <Field label="Nombre de services par mois, au plus">
        <Input type="number" inputMode="numeric" min={1} max={MAX_PER_MONTH} step={1} value={draft.maxPerMonth} onChange={(e) => set({ maxPerMonth: e.target.value })} placeholder="Pas de limite" className="sm:max-w-48" />
      </Field>
      {serviceTypes.length > 0 && (
        <fieldset>
          <legend className="mb-1.5 font-medium">Célébrations préférées (aucune cochée : toutes)</legend>
          <CheckboxChips choices={serviceTypes} selected={draft.serviceTypeIds} onChange={(serviceTypeIds) => set({ serviceTypeIds })} />
        </fieldset>
      )}
      <fieldset>
        <legend className="mb-1.5 font-medium">Moments préférés (aucun coché : tous)</legend>
        <CheckboxChips choices={MOMENTS} selected={draft.moments} onChange={(moments) => set({ moments })} />
      </fieldset>
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" checked={draft.withHousehold} onChange={(e) => set({ withHousehold: e.target.checked })} className="mt-0.5 size-4 shrink-0 accent-(--accent)" />
        <span>
          <span className="block font-medium">Servir en famille</span>
          <span className="block text-ink-soft">De préférence le même jour que les personnes du même foyer, quand c’est possible.</span>
        </span>
      </label>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={!dirty || saving}>
          Enregistrer
        </Button>
        <span role="status" className="text-ink-soft">
          {submitted && !dirty && 'Préférences enregistrées.'}
        </span>
      </div>
    </form>
  )
}
