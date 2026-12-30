import type { PlanProposal, ProposedAssignment } from '@rassemble/shared'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { fullName } from '../../lib/format'
import { useSave } from '../../lib/useSave'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { historyLabel, PREFERS_OTHER_MOMENTS, PREFERS_OTHERS, WITH_HOUSEHOLD } from './proposalUtils'
import { useProposal } from './useProposal'

/** Each suggested person can be left out; nothing is saved before the admin confirms. */
export function ProposalForm({ planId, onDone }: { planId: string; onDone: () => void }) {
  const acceptProposal = useAppStore((s) => s.acceptProposal)
  const { proposal, error: loadError, reload } = useProposal(planId)
  const [removed, setRemoved] = useState<string[]>([])
  const { error, setError, saving, save } = useSave()

  const kept = proposal?.lines.filter((l) => !removed.includes(l.personId)) ?? []

  const restart = () => {
    setRemoved([])
    setError('')
    reload()
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (await save(() => acceptProposal(planId, kept))) onDone()
  }

  const problem = loadError || error
  return (
    <form onSubmit={submit} className="space-y-4 text-sm">
      {!proposal && !loadError && <p role="status">Recherche des bénévoles…</p>}
      {proposal && proposal.lines.length === 0 && proposal.empty.length === 0 && <p>Tous les postes sont pourvus.</p>}
      {proposal && proposal.lines.length > 0 && (
        <>
          <p className="text-ink-soft">
            Décochez les personnes à ne pas solliciter. Les autres verront une demande <b>en attente</b> dans leur portail, sans message envoyé.
          </p>
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {proposal.lines.map((line) => (
              <ProposalLine
                key={line.personId}
                line={line}
                checked={!removed.includes(line.personId)}
                onChange={(keep) => setRemoved((ids) => (keep ? ids.filter((id) => id !== line.personId) : [...ids, line.personId]))}
              />
            ))}
          </ul>
        </>
      )}
      {proposal && proposal.empty.length > 0 && <EmptySeats empty={proposal.empty} />}
      {problem && <ErrorMessage>{problem}</ErrorMessage>}
      <div className="flex flex-wrap justify-end gap-2">
        {problem && (
          <Button variant="secondary" onClick={restart} disabled={saving}>
            Refaire la proposition
          </Button>
        )}
        {proposal && proposal.lines.length > 0 && (
          <Button type="submit" disabled={saving || kept.length === 0}>
            {saving ? 'Enregistrement…' : `Affecter (${kept.length})`}
          </Button>
        )}
      </div>
    </form>
  )
}

function ProposalLine({ line, checked, onChange }: { line: ProposedAssignment; checked: boolean; onChange: (keep: boolean) => void }) {
  const person = usePeopleById().get(line.personId)
  const team = useAppStore((s) => s.teams.find((t) => t.id === line.teamId))
  return (
    <li>
      <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-(--accent)" />
        <span className="min-w-0">
          <span className="block font-medium">
            {line.position} ({team?.name}) : {person ? fullName(person) : 'personne inconnue'}
          </span>
          <span className="block text-xs text-ink-soft">{historyLabel(line)}</span>
          {line.withHousehold && <span className="block text-xs text-ink-soft">{WITH_HOUSEHOLD[line.withHousehold]}</span>}
          {line.prefersOtherTypes && <span className="block text-xs text-amber-700">{PREFERS_OTHERS}</span>}
          {line.prefersOtherMoments && <span className="block text-xs text-amber-700">{PREFERS_OTHER_MOMENTS}</span>}
        </span>
      </label>
    </li>
  )
}

function EmptySeats({ empty }: { empty: PlanProposal['empty'] }) {
  const teams = useAppStore((s) => s.teams)
  return (
    <div>
      <h3 className="mb-1.5 font-semibold">Postes sans proposition</h3>
      <ul className="space-y-2">
        {empty.map(({ teamId, position, seats, reason }) => (
          <li key={`${teamId}/${position}`}>
            <span className="font-medium">
              {position} ({teams.find((t) => t.id === teamId)?.name}){seats > 1 && `, ${seats} places`}
            </span>
            <span className="block text-xs text-ink-soft">{reason}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
