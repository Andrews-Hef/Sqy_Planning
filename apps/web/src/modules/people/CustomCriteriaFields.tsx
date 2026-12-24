import type { CustomCriterion, CustomField } from '@rassemble/shared'
import { CheckboxChips } from '../../components/ui/CheckboxChips'
import { Field, Input, Select } from '../../components/ui/Field'
import { useAppStore } from '../../store/useAppStore'
import { DAY_MAX, DAY_MIN, TEXT_MAX } from './customFields'
import { conditionOf, CUSTOM_CONDITIONS, withCondition, type CustomCondition } from './listUtils'
import { TargetSelect } from './TargetSelect'

interface Props {
  value: CustomCriterion[]
  onChange: (value: CustomCriterion[]) => void
}

/** One condition per custom field. A criterion on a field deleted since stays visible, until it is removed. */
export function CustomCriteriaFields({ value, onChange }: Props) {
  const fields = useAppStore((s) => s.customFields)
  const deleted = value.filter((c) => !fields.some((f) => f.id === c.fieldId))
  const setCondition = (fieldId: string, condition: CustomCondition | '') => onChange(withCondition(value, fieldId, condition))
  if (!fields.length && !deleted.length) return null

  return (
    <fieldset className="min-w-0">
      <legend className="mb-3 text-sm font-semibold">Champs personnalisés</legend>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {deleted.map((c) => (
          <TargetSelect key={c.fieldId} label="Champ personnalisé" none="Retirer ce critère" deleted="Champ supprimé" options={[]} value={c.fieldId} onChange={() => setCondition(c.fieldId, '')} />
        ))}
        {fields.map((f) => {
          const criterion = value.find((c) => c.fieldId === f.id)
          return (
            <div key={f.id} className="min-w-0 space-y-2">
              <Field label={f.name} className="break-words">
                <Select value={criterion ? conditionOf(criterion) : ''} onChange={(e) => setCondition(f.id, e.target.value as CustomCondition | '')}>
                  <option value="">Peu importe</option>
                  {CUSTOM_CONDITIONS[f.type].map(([condition, label]) => (
                    <option key={condition} value={condition}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
              {criterion && <ConditionDetails field={f} criterion={criterion} onChange={(next) => onChange(value.map((c) => (c === criterion ? next : c)))} />}
            </div>
          )
        })}
      </div>
    </fieldset>
  )
}

/** What completes a condition: the text, the dates or the choices looked for. */
function ConditionDetails({ field, criterion, onChange }: { field: CustomField; criterion: CustomCriterion; onChange: (criterion: CustomCriterion) => void }) {
  const set = (patch: Partial<CustomCriterion>) => onChange({ ...criterion, ...patch })
  switch (conditionOf(criterion)) {
    case 'contains':
      return <Input aria-label={`${field.name} : texte à chercher`} value={criterion.contains} maxLength={TEXT_MAX} placeholder="Texte à chercher" onChange={(e) => set({ contains: e.target.value })} />
    case 'period':
      return (
        <fieldset className="grid min-w-0 grid-cols-2 gap-2">
          <legend className="sr-only">{field.name} : période recherchée</legend>
          <Field label="À partir du" className="min-w-0">
            <Input type="date" value={criterion.from ?? ''} min={DAY_MIN} max={criterion.to || DAY_MAX} onChange={(e) => set({ from: e.target.value })} />
          </Field>
          <Field label="Jusqu’au" className="min-w-0">
            <Input type="date" value={criterion.to ?? ''} min={criterion.from || DAY_MIN} max={DAY_MAX} onChange={(e) => set({ to: e.target.value })} />
          </Field>
        </fieldset>
      )
    case 'options': {
      const chosen = criterion.options ?? []
      const deleted = chosen.filter((id) => !field.options.some((o) => o.id === id)).map((id) => ({ id, name: 'Choix supprimé' }))
      return (
        <fieldset className="min-w-0 break-words">
          <legend className="sr-only">{field.name} : choix recherchés</legend>
          <CheckboxChips choices={[...field.options, ...deleted]} selected={chosen} onChange={(options) => set({ options })} />
        </fieldset>
      )
    }
    default:
      return null
  }
}
