import type { Automation } from '@rassemble/shared'
import { Pause, Pencil, Play, Plus, Trash2, Zap } from 'lucide-react'
import { useState } from 'react'
import { BackLink } from '../../components/ui/BackLink'
import { Badge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { changesSince } from '../../lib/changes'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { AutomationFormModal, type AutomationDraft } from './AutomationFormModal'
import { delayText, whenText } from './automationUtils'
import { useAdmins } from './useAdmins'

/** « When this happens, create that task »: the rules, for the admins. */
export function AutomationsPage() {
  const automations = useAppStore((s) => s.automations)
  const [draft, setDraft] = useState<AutomationDraft | null>(null)

  return (
    <>
      <BackLink to="/tasks">Tâches</BackLink>
      <PageHeader
        title="Automatisations"
        subtitle="L’application crée une tâche pour vous quand quelque chose arrive."
        actions={
          <Button onClick={() => setDraft({})}>
            <Plus className="size-4" /> Nouvelle automatisation
          </Button>
        }
      />
      <Card>
        {automations.length ? (
          <ul className="divide-y divide-line">
            {automations.map((a) => (
              <AutomationRow key={a.id} automation={a} onEdit={() => setDraft(a)} />
            ))}
          </ul>
        ) : (
          <EmptyState icon={<Zap className="size-6" />} title="Aucune automatisation">
            Par exemple : quand un visiteur est ajouté, créer la tâche « Le contacter », à faire sous 3 jours.
          </EmptyState>
        )}
      </Card>
      <p className="mt-4 text-sm text-ink-soft">Un import de fiches ne crée aucune tâche.</p>
      <AutomationFormModal draft={draft} onClose={() => setDraft(null)} />
    </>
  )
}

function AutomationRow({ automation: a, onEdit }: { automation: Automation; onEdit: () => void }) {
  const forms = useAppStore((s) => s.forms)
  const update = useAppStore((s) => s.updateAutomation)
  const remove = useAppStore((s) => s.removeAutomation)
  const admins = useAdmins()
  const { error, saving, save } = useSave()
  const when = whenText(a, forms)
  const which = `« ${when} : ${a.title} »`

  return (
    <li className="px-5 py-4 text-sm">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-ink-soft">{when}</p>
          <p className="mt-0.5 font-medium break-words">
            Créer la tâche « {a.title} » {!a.active && <Badge tone="slate">En pause</Badge>}
          </p>
          <p className="mt-0.5 text-xs text-ink-soft">
            {delayText(a.days)}, {admins.find((x) => x.id === a.assigneeId)?.name ?? 'sans responsable'}
          </p>
        </div>
        <div className="flex shrink-0">
          <IconButton disabled={saving} aria-label={`${a.active ? 'Mettre en pause' : 'Reprendre'} ${which}`} title={a.active ? 'Mettre en pause' : 'Reprendre'} onClick={() => void save(() => update(a.id, changesSince({ active: a.active }, { active: !a.active })))}>
            {a.active ? <Pause className="size-4" /> : <Play className="size-4" />}
          </IconButton>
          <IconButton disabled={saving} aria-label={`Modifier ${which}`} title="Modifier" onClick={onEdit}>
            <Pencil className="size-4" />
          </IconButton>
          <IconButton
            disabled={saving}
            aria-label={`Supprimer ${which}`}
            title="Supprimer"
            className="hover:text-red-600"
            onClick={() => {
              if (confirm(`Supprimer l’automatisation ${which} ? Les tâches déjà créées restent.`)) void save(() => remove(a.id))
            }}
          >
            <Trash2 className="size-4" />
          </IconButton>
        </div>
      </div>
      {error && <ErrorMessage className="mt-2">{error}</ErrorMessage>}
    </li>
  )
}
