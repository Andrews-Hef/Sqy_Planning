import { ArrowDown, ArrowUp, X } from 'lucide-react'
import type { MouseEvent } from 'react'
import { IconButton } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Field'
import { LIMITS, type StepDraft } from './pathwayUtils'

interface Props {
  step: StepDraft
  number: number
  last: boolean
  isNew: boolean
  onChange: (patch: Partial<StepDraft>) => void
  onMove: (direction: -1 | 1) => void
  onRemove: () => void
}

/** One step of a pathway being written: its name, its delay, its place. */
export function StepEditor({ step, number, last, isNew, onChange, onMove, onRemove }: Props) {
  /** Moving the line takes the focus away: give it back, to the other arrow once at the end. */
  const move = (e: MouseEvent<HTMLButtonElement>, direction: -1 | 1) => {
    const button = e.currentTarget
    const other = direction === -1 ? button.nextElementSibling : button.previousElementSibling
    onMove(direction)
    requestAnimationFrame(() => (button.disabled && other instanceof HTMLElement ? other : button).focus())
  }

  return (
    <div role="group" aria-label={`Étape ${number}`} className="flex flex-wrap items-center gap-2">
      <span className="w-5 shrink-0 text-right text-sm text-ink-soft" aria-hidden>
        {number}
      </span>
      {/* A step just added is the next one to type; the first one leaves the focus to the name of the pathway. */}
      <Input aria-label={`Nom de l’étape ${number}`} placeholder="Nom de l’étape" autoFocus={isNew && number > 1} value={step.name} maxLength={LIMITS.name} onChange={(e) => onChange({ name: e.target.value })} className="min-w-0 flex-1 basis-44" />
      <div className="ml-auto flex items-center gap-1">
        <label className="flex items-center gap-1.5 text-sm text-ink-soft">
          <Input type="number" inputMode="numeric" min={1} max={LIMITS.days} aria-label={`Délai conseillé de l’étape ${number}, en jours`} value={step.days} onChange={(e) => onChange({ days: e.target.value })} className="w-18" />
          jours
        </label>
        <IconButton aria-label={`Monter l’étape ${number}`} title="Monter" disabled={number === 1} onClick={(e) => move(e, -1)}>
          <ArrowUp className="size-4" />
        </IconButton>
        <IconButton aria-label={`Descendre l’étape ${number}`} title="Descendre" disabled={last} onClick={(e) => move(e, 1)}>
          <ArrowDown className="size-4" />
        </IconButton>
        <IconButton aria-label={`Retirer l’étape ${number}`} title="Retirer" className="hover:text-red-600" onClick={onRemove}>
          <X className="size-4" />
        </IconButton>
      </div>
    </div>
  )
}
