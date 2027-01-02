import type { CustomField } from '@rassemble/shared'
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button, IconButton } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { CustomFieldFormModal } from './CustomFieldFormModal'
import { CUSTOM_TYPE_LABEL, FIELDS_MAX, removalQuestion } from './customFieldForm'

/** The fields added to the fiches: create, rename, order, delete. */
export function CustomFieldsCard() {
  const fields = useAppStore((s) => s.customFields)
  const moveCustomField = useAppStore((s) => s.moveCustomField)
  const removeCustomField = useAppStore((s) => s.removeCustomField)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<CustomField>()
  const { error, saving: busy, save } = useSave()
  const full = fields.length >= FIELDS_MAX

  const remove = (field: CustomField) => {
    const { customValues, personLists } = useAppStore.getState()
    if (confirm(removalQuestion(field, customValues, personLists))) void save(() => removeCustomField(field.id))
  }

  return (
    <Card>
      <CardHeader
        title="Champs personnalisés des fiches"
        subtitle="Des informations en plus sur chaque personne, visibles des administrateurs. Chacun retrouve les siennes en téléchargeant ses données."
        action={
          <Button size="sm" className="shrink-0" disabled={full} onClick={() => setCreating(true)} aria-label="Ajouter un champ">
            <Plus className="size-4" /> Ajouter
          </Button>
        }
      />
      <div className="space-y-4 p-5">
        <p className="text-sm text-ink-soft">
          Un champ personnalisé ajoute à chaque fiche une information que l’application ne prévoit pas : par exemple « Date de baptême », « Profession » ou « Langues parlées ». Il se remplit en modifiant une fiche, et sert aussi dans les listes, l’import et l’export.
        </p>
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">N’y mettez pas d’information de santé ni d’autre donnée sensible sans une bonne raison.</p>
        {fields.length === 0 ? (
          <p className="text-center text-sm text-ink-soft">Aucun champ pour l’instant.</p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {fields.map((f, i) => (
              <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
                <div className="min-w-40 flex-1 text-sm break-words">
                  <p className="font-semibold">{f.name}</p>
                  <p className="text-ink-soft">
                    {CUSTOM_TYPE_LABEL[f.type]}
                    {f.options.length > 0 && ` : ${f.options.map((o) => o.name).join(', ')}`}
                  </p>
                </div>
                <div className="flex">
                  <IconButton aria-label={`Monter « ${f.name} »`} title="Monter" disabled={busy || i === 0} onClick={() => void save(() => moveCustomField(f.id, -1))}>
                    <ArrowUp className="size-4" />
                  </IconButton>
                  <IconButton aria-label={`Descendre « ${f.name} »`} title="Descendre" disabled={busy || i === fields.length - 1} onClick={() => void save(() => moveCustomField(f.id, 1))}>
                    <ArrowDown className="size-4" />
                  </IconButton>
                  <IconButton aria-label={`Modifier « ${f.name} »`} title="Modifier" disabled={busy} onClick={() => setEditing(f)}>
                    <Pencil className="size-4" />
                  </IconButton>
                  <IconButton aria-label={`Supprimer « ${f.name} »`} title="Supprimer" className="hover:text-red-600" disabled={busy} onClick={() => remove(f)}>
                    <Trash2 className="size-4" />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
        )}
        {full && <p className="text-sm text-ink-soft">{FIELDS_MAX} champs au plus : supprimez-en un pour en ajouter un autre.</p>}
        {error && <ErrorMessage>{error}</ErrorMessage>}
      </div>
      <CustomFieldFormModal open={creating} onClose={() => setCreating(false)} />
      <CustomFieldFormModal open={!!editing} onClose={() => setEditing(undefined)} field={editing} />
    </Card>
  )
}
