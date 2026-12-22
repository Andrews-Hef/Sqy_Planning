import type { FormQuestion, FormValue } from '@rassemble/shared'
import { useId } from 'react'
import { CheckboxChips } from '../components/ui/CheckboxChips'
import { Field, Textarea } from '../components/ui/Field'
import { LIMITS } from '../modules/forms/formUtils'
import { CustomFieldInput } from '../modules/people/CustomFieldInputs'

interface Props {
  question: FormQuestion
  value: FormValue | undefined
  error?: string
  onChange: (value: FormValue | undefined) => void
}

/** One question of a form, with the control of its type. */
export function FormQuestionInput({ question: q, value, error, onChange }: Props) {
  const errorId = useId()
  const label = q.required ? `${q.title} *` : q.title
  const help = q.help && <span className="mt-1 block text-xs text-ink-soft">{q.help}</span>

  if (q.type === 'choices')
    return (
      <fieldset data-question={q.id} aria-describedby={error && errorId} className="min-w-0 break-words">
        <legend className="mb-1.5 text-sm font-medium">{label}</legend>
        <CheckboxChips choices={q.options} selected={Array.isArray(value) ? value : []} onChange={onChange} />
        {help}
        {error && (
          <p id={errorId} role="alert" className="mt-1 text-xs text-red-600">
            {error}
          </p>
        )}
      </fieldset>
    )
  return (
    <div data-question={q.id}>
      <Field label={label} error={error} className="min-w-0 break-words">
        {q.type === 'long' ? (
          <Textarea rows={4} value={typeof value === 'string' ? value : ''} maxLength={LIMITS.longText} onChange={(e) => onChange(e.target.value)} />
        ) : (
          <CustomFieldInput field={{ type: q.type, options: q.options }} value={Array.isArray(value) ? undefined : value} onChange={onChange} />
        )}
        {help}
      </Field>
    </div>
  )
}
