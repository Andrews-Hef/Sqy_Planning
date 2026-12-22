import type { MergeSource } from '@rassemble/shared'
import { cn } from '../../lib/format'
import type { FieldComparison } from './mergeUtils'

interface Props {
  comparison: FieldComparison
  /** Absent until the admin has chosen. */
  value?: MergeSource | 'both'
  onChange: (value: MergeSource | 'both') => void
}

/** One field of the two fiches side by side: which value stays. */
export function MergeFieldChoice({ comparison: { field, label, kept, absorbed, canUnite }, value, onChange }: Props) {
  const options = [
    { source: 'kept' as const, title: 'Cette fiche', text: kept || '—' },
    { source: 'absorbed' as const, title: 'L’autre fiche', text: absorbed || '—' },
    ...(canUnite ? [{ source: 'both' as const, title: 'Réunir les deux', text: '' }] : []),
  ]
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map(({ source, title, text }) => (
          <label
            key={source}
            className={cn(
              'flex min-w-0 cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-sm',
              value === source ? 'border-(--accent) bg-(--accent)/6' : 'border-line',
              source === 'both' && 'col-span-2',
            )}
          >
            <input type="radio" name={`fusion-${field}`} className="mt-0.5 size-4 shrink-0 accent-(--accent)" checked={value === source} onChange={() => onChange(source)} />
            <span className="min-w-0">
              <span className="block text-xs text-ink-soft">{title}</span>
              <span className="block break-words whitespace-pre-line">{text}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
