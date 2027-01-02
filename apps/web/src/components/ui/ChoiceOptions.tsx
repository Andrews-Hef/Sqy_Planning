import type { ListChoice } from '@rassemble/shared'

/** The <option>s of a list edited in the settings. The current one stays visible if it was removed meanwhile, so that it does not change unnoticed. */
export function ChoiceOptions({ choices, value }: { choices: ListChoice[]; value: string }) {
  return (
    <>
      {value && !choices.some((c) => c.id === value) && <option value={value}>Choix retiré</option>}
      {choices.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </>
  )
}
