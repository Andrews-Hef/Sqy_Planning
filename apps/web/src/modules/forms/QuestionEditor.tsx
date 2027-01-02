import type { FormQuestionType } from '@rassemble/shared'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import type { MouseEvent } from 'react'
import { IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Field, Input, Select } from '../../components/ui/Field'
import { CustomFieldOptions } from '../settings/CustomFieldOptions'
import { hasChoices } from '../settings/customFieldForm'
import { LIMITS, QUESTION_TYPE_LABEL, type QuestionDraft } from './formUtils'

interface Props {
  question: QuestionDraft
  number: number
  last: boolean
  /** Someone has already answered. */
  typeLocked: boolean
  onChange: (patch: Partial<QuestionDraft>) => void
  onMove: (direction: -1 | 1) => void
  onRemove: () => void
}

/** One question of a form being written. */
export function QuestionEditor({ question: q, number, last, typeLocked, onChange, onMove, onRemove }: Props) {
  /** Moving the card takes the focus away: give it back, to the other arrow once at the end. */
  const move = (e: MouseEvent<HTMLButtonElement>, direction: -1 | 1) => {
    const button = e.currentTarget
    const other = direction === -1 ? button.nextElementSibling : button.previousElementSibling
    onMove(direction)
    requestAnimationFrame(() => (button.disabled && other instanceof HTMLElement ? other : button).focus())
  }

  return (
    <Card role="group" aria-label={`Question ${number}`} className="space-y-4 p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold">Question {number}</p>
        <div className="flex">
          <IconButton aria-label={`Monter la question ${number}`} title="Monter" disabled={number === 1} onClick={(e) => move(e, -1)}>
            <ArrowUp className="size-4" />
          </IconButton>
          <IconButton aria-label={`Descendre la question ${number}`} title="Descendre" disabled={last} onClick={(e) => move(e, 1)}>
            <ArrowDown className="size-4" />
          </IconButton>
          <IconButton aria-label={`Supprimer la question ${number}`} title="Supprimer" className="hover:text-red-600" onClick={onRemove}>
            <Trash2 className="size-4" />
          </IconButton>
        </div>
      </div>
      <Field label="Question *">
        {/* A question just added is the next one to type. */}
        <Input autoFocus={!q.id} value={q.title} maxLength={LIMITS.question} onChange={(e) => onChange({ title: e.target.value })} />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Type de réponse">
          <Select value={q.type} disabled={typeLocked} onChange={(e) => onChange({ type: e.target.value as FormQuestionType })}>
            {Object.entries(QUESTION_TYPE_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Aide affichée sous la question">
          <Input value={q.help} maxLength={LIMITS.help} onChange={(e) => onChange({ help: e.target.value })} />
        </Field>
      </div>
      {hasChoices(q.type) && <CustomFieldOptions options={q.options} onChange={(options) => onChange({ options })} help="Renommer un choix garde les réponses déjà données. Retirer un choix les efface, après confirmation." />}
      <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" checked={q.required} onChange={(e) => onChange({ required: e.target.checked })} className="accent-(--accent)" /> Réponse obligatoire
      </label>
    </Card>
  )
}
