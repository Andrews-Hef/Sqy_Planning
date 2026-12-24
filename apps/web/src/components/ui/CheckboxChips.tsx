/** Several choices among named things, one framed checkbox each. Wrap in a fieldset with a legend. */
export function CheckboxChips<Id extends string>({ choices, selected, onChange }: { choices: { id: Id; name: string }[]; selected: Id[]; onChange: (ids: Id[]) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {choices.map(({ id, name }) => (
        <label key={id} className="inline-flex max-w-full cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm has-checked:border-(--accent) has-checked:bg-(--accent)/8">
          <input
            type="checkbox"
            checked={selected.includes(id)}
            onChange={(e) => onChange(e.target.checked ? [...selected, id] : selected.filter((x) => x !== id))}
            className="shrink-0 accent-(--accent)"
          />
          <span className="min-w-0">{name}</span>
        </label>
      ))}
    </div>
  )
}
