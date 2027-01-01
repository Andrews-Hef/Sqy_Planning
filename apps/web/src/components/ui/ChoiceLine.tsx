/** A box to tick, with what it does underneath. */
export function ChoiceLine({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-start gap-3">
      <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-(--accent)" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0">
        <span className="block font-medium">{label}</span>
        <span className="block break-words text-ink-soft">{hint}</span>
      </span>
    </label>
  )
}
