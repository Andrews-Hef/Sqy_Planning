import { ReferenceLink } from '../../../app/ReferenceLink'
import type { Pathway, PathwayFollowUp } from '@rassemble/shared'
import { useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { Card, CardHeader } from '../../../components/ui/Card'
import { HistoryPending } from '../../../components/ui/HistoryPending'
import { todayIn } from '../../../lib/churchTime'
import { fullName, plural } from '../../../lib/format'
import { useHistory } from '../../../lib/useHistory'
import { useAppStore, usePeopleById } from '../../../store/useAppStore'
import { FollowUpRow } from './FollowUpRow'
import { going, isLate, over } from './pathwayUtils'

/** Finished follow-ups shown before « Tout afficher ». */
const OVER_SHOWN = 10

/** The people of a pathway, step by step, then those who have finished or stopped. */
export function PathwaySteps({ pathway }: { pathway: Pathway }) {
  const all = useAppStore((s) => s.pathwayFollowUps)
  const history = useHistory(`pathways/${pathway.id}`)
  const timeZone = useAppStore((s) => s.timeZone)
  const [lateOnly, setLateOnly] = useState(false)
  const [allOver, setAllOver] = useState(false)
  const followUps = all.filter((f) => f.pathwayId === pathway.id)
  const current = going(followUps)
  const today = todayIn(timeZone)
  const late = current.filter((f) => isLate(f, pathway, today, timeZone))
  const finished = over(followUps)
  const filtering = lateOnly && late.length > 0
  const shown = filtering ? late : current

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <p role="status">
          {plural(current.length, 'personne suivie', 'personnes suivies')}, {late.length ? <strong className="font-semibold text-red-700">{late.length} en retard</strong> : 'aucune en retard'}
        </p>
        {late.length > 0 && (
          <label className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={lateOnly} onChange={(e) => setLateOnly(e.target.checked)} className="accent-(--accent)" /> En retard seulement
          </label>
        )}
      </div>

      {pathway.steps.map((step, i) => {
        const inside = shown.filter((f) => f.stepId === step.id)
        if (filtering && !inside.length) return null
        return (
          <Card key={step.id}>
            <CardHeader title={<span className="wrap-anywhere">{`${i + 1}. ${step.name} (${inside.length})`}</span>} subtitle={step.days ? `Délai conseillé : ${plural(step.days, 'jour')}` : undefined} />
            {inside.length ? <Rows followUps={inside} pathway={pathway} /> : <p className="px-5 py-4 text-sm text-ink-soft">Personne à cette étape.</p>}
          </Card>
        )
      })}

      {!filtering && !history.ready && (
        <Card>
          <CardHeader title="Terminés ou arrêtés" />
          <HistoryPending error={history.error} retry={history.retry} />
        </Card>
      )}
      {!filtering && history.ready && finished.length > 0 && (
        <Card>
          <CardHeader title={`Terminés ou arrêtés (${finished.length})`} />
          <Rows followUps={allOver ? finished : finished.slice(0, OVER_SHOWN)} pathway={pathway} />
          {finished.length > OVER_SHOWN && !allOver && (
            <div className="border-t border-line px-5 py-3">
              <Button size="sm" variant="secondary" onClick={() => setAllOver(true)}>
                Tout afficher ({finished.length})
              </Button>
            </div>
          )}
        </Card>
      )}
    </>
  )
}

function Rows({ followUps, pathway }: { followUps: PathwayFollowUp[]; pathway: Pathway }) {
  const peopleById = usePeopleById()
  return (
    <ul className="divide-y divide-line">
      {followUps.map((f) => {
        const person = peopleById.get(f.personId)
        const name = person ? fullName(person) : 'Fiche supprimée'
        const title = (
          <ReferenceLink permission="people" to={`/people/${f.personId}`} className="hover:underline">
            {name}
          </ReferenceLink>
        )
        return <FollowUpRow key={f.id} followUp={f} pathway={pathway} title={title} label={name} />
      })}
    </ul>
  )
}
