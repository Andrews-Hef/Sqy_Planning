import type { Period } from '../../lib/period'
import { Field, Input } from './Field'

/** The two dates of a period, both included. */
export function PeriodFields({ period, onChange }: { period: Period; onChange: (period: Period) => void }) {
  return (
    <div className="mb-3 flex flex-wrap gap-4">
      <Field label="Du">
        <Input type="date" value={period.from} onChange={(e) => onChange({ ...period, from: e.target.value })} />
      </Field>
      <Field label="Au">
        <Input type="date" value={period.to} onChange={(e) => onChange({ ...period, to: e.target.value })} />
      </Field>
    </div>
  )
}
