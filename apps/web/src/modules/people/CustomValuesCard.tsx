import { useMemo } from 'react'
import { Card, CardHeader } from '../../components/ui/Card'
import { useAppStore } from '../../store/useAppStore'
import { customText, valuesOf } from './customFields'

/** The custom fields of a fiche (admins only). Nothing while no field exists. */
export function CustomValuesCard({ personId }: { personId: string }) {
  const fields = useAppStore((s) => s.customFields)
  const all = useAppStore((s) => s.customValues)
  const values = useMemo(() => valuesOf(all, personId), [all, personId])
  if (!fields.length) return null

  return (
    <Card>
      <CardHeader title="Champs personnalisés" subtitle="Visibles des administrateurs seulement." />
      <dl className="space-y-3 px-5 py-4 text-sm">
        {fields.map((f) => (
          <div key={f.id} className="break-words">
            <dt className="text-xs text-ink-soft">{f.name}</dt>
            <dd>{customText(f, values[f.id]) || 'Non renseigné'}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}
