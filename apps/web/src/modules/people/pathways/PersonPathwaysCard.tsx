import type { Person } from '@rassemble/shared'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { Card, CardHeader } from '../../../components/ui/Card'
import { HistoryPending } from '../../../components/ui/HistoryPending'
import type { History } from '../../../lib/useHistory'
import { useAppStore } from '../../../store/useAppStore'
import { FollowUpRow } from './FollowUpRow'
import { going, over } from './pathwayUtils'
import { PlacementModal } from './PlacementModal'

/** The pathways someone follows, from their page (admins only): going on first, then over. `history`: of the person. */
export function PersonPathwaysCard({ person, history }: { person: Person; history: History }) {
  const pathways = useAppStore((s) => s.pathways)
  const all = useAppStore((s) => s.pathwayFollowUps)
  const [placing, setPlacing] = useState(false)
  const followUps = all.filter((f) => f.personId === person.id)
  const current = going(followUps)
  const shown = history.ready ? [...current, ...over(followUps)] : current
  const canEnter = pathways.some((p) => !current.some((f) => f.pathwayId === p.id))

  return (
    <Card>
      <CardHeader
        title="Parcours"
        subtitle="Visibles des administrateurs et des responsables des parcours seulement"
        action={
          canEnter && (
            <Button size="sm" variant="secondary" className="shrink-0" onClick={() => setPlacing(true)}>
              <Plus className="size-4" /> Placer
            </Button>
          )
        }
      />
      {shown.length > 0 && (
        <ul className="divide-y divide-line">
          {shown.map((f) => {
            const pathway = pathways.find((p) => p.id === f.pathwayId)
            if (!pathway) return null
            const title = (
              <Link to={`/people/pathways?parcours=${pathway.id}`} className="hover:underline">
                {pathway.name}
              </Link>
            )
            return <FollowUpRow key={f.id} followUp={f} pathway={pathway} title={title} label={pathway.name} showStep />
          })}
        </ul>
      )}
      {!history.ready && <HistoryPending error={history.error} retry={history.retry} />}
      {history.ready && !shown.length && (
        <p className="px-5 py-6 text-center text-sm text-ink-soft">
          {pathways.length ? (
            'Aucun parcours suivi.'
          ) : (
            <>
              Aucun parcours n’existe encore.{' '}
              <Link to="/people/pathways" className="font-semibold text-(--accent) hover:underline">
                Créer un parcours
              </Link>
            </>
          )}
        </p>
      )}
      <PlacementModal open={placing} onClose={() => setPlacing(false)} person={person} />
    </Card>
  )
}
