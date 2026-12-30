import { X } from 'lucide-react'
import { cn } from '../../lib/format'

/** Tags to switch on or off, one button each. */
export function TagToggles({ choices, selected, onChange }: { choices: string[]; selected: string[]; onChange: (tags: string[]) => void }) {
  return choices.map((tag) => {
    const on = selected.includes(tag)
    return (
      <button
        key={tag}
        type="button"
        aria-pressed={on}
        onClick={() => onChange(on ? selected.filter((t) => t !== tag) : [...selected, tag])}
        className={cn(
          'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition',
          on ? 'border-(--accent) accent-fill text-white' : 'border-line bg-white text-ink-soft hover:border-(--accent)/40',
        )}
      >
        {tag}
        {on && <X className="size-3" />}
      </button>
    )
  })
}
