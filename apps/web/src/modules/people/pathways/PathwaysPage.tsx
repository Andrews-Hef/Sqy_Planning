import { useAccess } from '../../../app/useAccess'
import type { Pathway } from '@rassemble/shared'
import { Pencil, Plus, Route, SearchX, Trash2, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BackLink } from '../../../components/ui/BackLink'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { ErrorMessage } from '../../../components/ui/ErrorMessage'
import { Field, Select } from '../../../components/ui/Field'
import { EmptyState, PageHeader } from '../../../components/ui/PageHeader'
import { useSave } from '../../../lib/useSave'
import { useAppStore } from '../../../store/useAppStore'
import { withLossConfirmed } from '../../forms/formUtils'
import { PathwayFormModal } from './PathwayFormModal'
import { PathwaySteps } from './PathwaySteps'
import { PlacementModal } from './PlacementModal'

export function PathwaysPage() {
  const { can } = useAccess()
  const pathways = useAppStore((s) => s.pathways)
  const [params, setParams] = useSearchParams()
  const asked = params.get('parcours')
  const pathway = asked ? pathways.find((p) => p.id === asked) : pathways[0]
  const open = (id?: string) => setParams(id ? { parcours: id } : {}, { replace: true })
  const [draft, setDraft] = useState<Pathway | 'new' | null>(null)

  return (
    <>
      {can('people') && <BackLink to="/people">Personnes</BackLink>}
      <PageHeader
        title="Parcours"
        subtitle="Où en est chaque personne suivie. Visible des administrateurs et des responsables des parcours seulement."
        actions={
          <Button onClick={() => setDraft('new')}>
            <Plus className="size-4" /> Nouveau parcours
          </Button>
        }
      />

      {pathway ? (
        <div className="space-y-6">
          <Field label="Parcours affiché" className="max-w-sm">
            <Select value={pathway.id} onChange={(e) => open(e.target.value)}>
              {pathways.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <PathwayActions key={pathway.id} pathway={pathway} onEdit={() => setDraft(pathway)} onRemoved={() => open()} />
          <PathwaySteps key={`etapes-${pathway.id}`} pathway={pathway} />
        </div>
      ) : (
        <Card>
          {pathways.length ? (
            <EmptyState icon={<SearchX className="size-6" />} title="Ce parcours n’existe plus">
              <Button variant="secondary" className="mt-2" onClick={() => open()}>
                Voir les autres parcours
              </Button>
            </EmptyState>
          ) : (
            <EmptyState icon={<Route className="size-6" />} title="Aucun parcours">
              Un parcours est une suite d’étapes, par exemple pour accueillir un visiteur. Créez-en un, puis placez-y des personnes.
            </EmptyState>
          )}
        </Card>
      )}

      <PathwayFormModal
        draft={draft}
        onClose={() => setDraft(null)}
        onSaved={(id) => {
          setDraft(null)
          open(id)
        }}
      />
    </>
  )
}

function PathwayActions({ pathway, onEdit, onRemoved }: { pathway: Pathway; onEdit: () => void; onRemoved: () => void }) {
  const removePathway = useAppStore((s) => s.removePathway)
  const [placing, setPlacing] = useState(false)
  const { error, saving, save } = useSave()

  /** Asked again, with their number, when finished follow-ups would be erased. */
  const remove = () => {
    if (!confirm(`Supprimer le parcours « ${pathway.name} » ?`)) return
    void save(async () => {
      if (await withLossConfirmed((loss) => removePathway(pathway.id, loss), confirm)) onRemoved()
    })
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setPlacing(true)}>
          <UserPlus className="size-4" /> Placer une personne
        </Button>
        <Button variant="secondary" onClick={onEdit}>
          <Pencil className="size-4" /> Modifier
        </Button>
        <Button variant="danger" disabled={saving} onClick={remove}>
          <Trash2 className="size-4" /> Supprimer
        </Button>
      </div>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <PlacementModal open={placing} onClose={() => setPlacing(false)} pathway={pathway} />
    </div>
  )
}
