import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { CheckboxChips } from '../../components/ui/CheckboxChips'
import { Field, Input } from '../../components/ui/Field'
import { useAppStore } from '../../store/useAppStore'
import { MAX_PER_MONTH, samePreference, toPreference } from './proposalUtils'

/**
 * How often and where a volunteer wishes to serve. Used by members in their portal (their
 * own) and by admins on a person's page. Mount with a `key` for another person.
 */
export function ServicePreferences({ personId, intro }: { personId: string; intro?: string }) {
  const saved = useAppStore((s) => s.servicePreferences.find((p) => p.personId === personId))
  const serviceTypes = useAppStore((s) => s.serviceTypes)
  const save = useAppStore((s) => s.saveServicePreference)
  const [maxPerMonth, setMaxPerMonth] = useState(String(saved?.maxPerMonth ?? ''))
  const [typeIds, setTypeIds] = useState(saved?.serviceTypeIds ?? [])
  const [submitted, setSubmitted] = useState(false)

  const preference = toPreference(personId, maxPerMonth, typeIds)
  const unchanged = samePreference(saved, preference)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    save(preference)
    setSubmitted(true)
  }

  return (
    <form onSubmit={submit} className="space-y-4 text-sm">
      {intro && <p className="text-ink-soft">{intro}</p>}
      <Field label="Nombre de services par mois, au plus">
        <Input type="number" inputMode="numeric" min={1} max={MAX_PER_MONTH} step={1} value={maxPerMonth} onChange={(e) => setMaxPerMonth(e.target.value)} placeholder="Pas de limite" className="sm:max-w-48" />
      </Field>
      {serviceTypes.length > 0 && (
        <fieldset>
          <legend className="mb-1.5 font-medium">Célébrations préférées (aucune cochée : toutes)</legend>
          <CheckboxChips choices={serviceTypes} selected={typeIds} onChange={setTypeIds} />
        </fieldset>
      )}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={unchanged}>
          Enregistrer
        </Button>
        <span role="status" className="text-ink-soft">
          {submitted && unchanged && 'Préférences enregistrées.'}
        </span>
      </div>
    </form>
  )
}
