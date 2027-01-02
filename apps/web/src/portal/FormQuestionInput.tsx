import type { CustomValue, FormQuestion } from '@rassemble/shared'
import { Field, Textarea } from '../components/ui/Field'
import { LIMITS } from '../modules/forms/formUtils'
import { ChoicesInput, CustomFieldInput } from '../modules/people/CustomFieldInputs'

interface Props {
  question: FormQuestion
  value: CustomValue | undefined
  error?: string
  onChange: (value: CustomValue | undefined) => void
}

/** One question of a form, with the control of its type. */
export function FormQuestionInput({ question: q, value, error, onChange }: Props) {
  const label = q.required ? `${q.title} *` : q.title
  const help = q.help && <span className="mt-1 block text-xs text-ink-soft">{q.help}</span>

  return (
    <div data-question={q.id}>
      {q.type === 'choices' ? (
        <ChoicesInput label={label} options={q.options} value={value} onChange={onChange} help={help} error={error} />
      ) : (
        <Field label={label} error={error} className="min-w-0 break-words">
          {q.type === 'long' ? (
            <Textarea rows={4} value={typeof value === 'string' ? value : ''} maxLength={LIMITS.longText} onChange={(e) => onChange(e.target.value)} />
          ) : (
            <CustomFieldInput field={{ type: q.type, options: q.options }} value={value} onChange={onChange} />
          )}
          {help}
        </Field>
      )}
    </div>
  )
}
