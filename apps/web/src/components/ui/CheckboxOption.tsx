import { useId, type ReactNode } from 'react'

/** A setting to turn on or off, with what it changes written below. */
export function CheckboxOption({ checked, onChange, label, children, disabled }: { checked: boolean; onChange: (checked: boolean) => void; label: string; children: ReactNode; disabled?: boolean }) {
  const hintId = useId()
  return (
    <div className="text-sm">
      <label className="flex items-start gap-2.5 font-medium">
        <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-describedby={hintId} className="mt-0.5 size-4 shrink-0 accent-(--accent)" />
        {label}
      </label>
      <p id={hintId} className="mt-0.5 pl-6.5 text-xs text-ink-soft">
        {children}
      </p>
    </div>
  )
}
