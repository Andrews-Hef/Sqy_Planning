import { Plus, X } from 'lucide-react'
import { Button, IconButton } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { NAME_MAX, OPTIONS_MAX, type OptionDraft } from './customFieldForm'

/** The choices of a list, one per line. Renaming one keeps the values of the fiches. */
export function CustomFieldOptions({ options, onChange }: { options: OptionDraft[]; onChange: (options: OptionDraft[]) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">Choix *</legend>
      <ul className="space-y-2">
        {options.map((o, i) => (
          <li key={o.key} className="flex items-center gap-2">
            <Input
              aria-label={`Choix ${i + 1}`}
              // A line just added is the next one to type.
              autoFocus={!o.id}
              value={o.name}
              maxLength={NAME_MAX}
              onChange={(e) => onChange(options.map((x) => (x.key === o.key ? { ...x, name: e.target.value } : x)))}
            />
            <IconButton aria-label={`Retirer le choix ${o.name || i + 1}`} title="Retirer" onClick={() => onChange(options.filter((x) => x.key !== o.key))}>
              <X className="size-4" />
            </IconButton>
          </li>
        ))}
      </ul>
      <Button size="sm" variant="secondary" className="mt-2" disabled={options.length >= OPTIONS_MAX} onClick={() => onChange([...options, { key: crypto.randomUUID(), name: '' }])}>
        <Plus className="size-4" /> Ajouter un choix
      </Button>
      <p className="mt-2 text-xs text-ink-soft">Renommer un choix garde les réponses déjà enregistrées. Un choix utilisé sur une fiche ne peut pas être retiré. Une liste enregistrée qui cherche un choix retiré ne s’affiche plus tant que son critère n’est pas corrigé.</p>
    </fieldset>
  )
}
