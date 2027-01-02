import { ReferenceLink } from '../../app/ReferenceLink'
import { useAccess } from '../../app/useAccess'
import { Settings2, TriangleAlert, UserPlus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../../components/ui/Avatar'
import { ASSIGNMENT_LABEL, Badge } from '../../components/ui/Badge'
import { IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'
import { SearchInput } from '../../components/ui/SearchInput'
import { byLastName, cn, fullName, normalize } from '../../lib/format'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import type { AssignmentStatus, Plan, Team } from '@rassemble/shared'
import { OpenPositionControl } from './OpenPositionControl'
import { ProposalButton } from './ProposalButton'
import { conflictFor, conflictLabel, neededPositions, positionsFor, teamsForPlan } from './planUtils'
import { servicesThatMonth, unmetWishes } from './proposalUtils'

const STATUS_STYLE: Record<AssignmentStatus, string> = {
  confirmed: 'bg-green-50 text-green-700 border-green-200',
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  declined: 'bg-red-50 text-red-700 border-red-200',
}

/** Volunteer scheduling: one card per team, one row per position. */
export function TeamsPanel({ plan }: { plan: Plan }) {
  const { can } = useAccess()
  const allTeams = useAppStore((s) => s.teams)
  const [picker, setPicker] = useState<{ team: Team; position: string } | null>(null)
  const teams = teamsForPlan(plan, allTeams)

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {teams.length > 0 && <ProposalButton plan={plan} />}
      {teams.length === 0 && (
        <Card className="p-6 text-center text-sm text-ink-soft md:col-span-2">
          Aucune équipe ne sert sur ce type de célébration.{' '}
          {can('teams') && <Link to="/services/setup" className="inline-flex items-center gap-1 font-semibold text-(--accent) hover:underline">
            <Settings2 className="size-4" /> Configurer les équipes
          </Link>}
        </Card>
      )}
      {teams.map((team) => (
        <TeamCard key={team.id} plan={plan} team={team} onAdd={(position) => setPicker({ team, position })} />
      ))}

      <Modal open={picker !== null} onClose={() => setPicker(null)} title={picker ? `${picker.position} — ${picker.team.name}` : ''}>
        {picker && <PersonPicker plan={plan} team={picker.team} position={picker.position} onDone={() => setPicker(null)} />}
      </Modal>
    </div>
  )
}

function TeamCard({ plan, team, onAdd }: { plan: Plan; team: Team; onAdd: (position: string) => void }) {
  const setAssignmentStatus = useAppStore((s) => s.setAssignmentStatus)
  const unassign = useAppStore((s) => s.unassign)
  const plans = useAppStore((s) => s.plans)
  const unavailabilities = useAppStore((s) => s.unavailabilities)
  const timeZone = useAppStore((s) => s.timeZone)
  const peopleById = usePeopleById()
  const assignments = plan.assignments.filter((a) => a.teamId === team.id)
  const confirmed = assignments.filter((a) => a.status === 'confirmed').length
  const positions = positionsFor(team, plan)
  const leader = team.leaderId ? peopleById.get(team.leaderId) : undefined

  return (
    <Card>
      <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3">
        <div className="min-w-0">
          <h2 className="font-semibold">{team.name}</h2>
          {leader && <p className="truncate text-xs text-ink-soft">Responsable : {fullName(leader)}</p>}
        </div>
        <span className="shrink-0 text-sm text-ink-soft">
          {confirmed}/{neededPositions(team, plan).length} confirmés
        </span>
      </div>
      <ul className="divide-y divide-line">
        {positions.map((position) => {
          const removed = !team.positions.includes(position)
          const filled = assignments.filter((a) => a.position === position)
          return (
            <li key={position} className="px-5 py-2.5">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-xs font-semibold text-ink-soft">
                  {position}
                  {removed && <span className="ml-1.5 font-normal normal-case">(poste retiré de l’équipe)</span>}
                </span>
                {!removed && <button
                  type="button"
                  onClick={() => onAdd(position)}
                  aria-label={`Assigner : ${position} (${team.name})`}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold text-(--accent) transition hover:bg-(--accent)/10"
                >
                  <UserPlus className="size-3.5" /> Assigner
                </button>}
              </div>
              {filled.length === 0 ? (
                <p className="py-1 text-sm text-ink-soft italic">Poste à pourvoir</p>
              ) : (
                <ul className="space-y-1.5">
                  {filled.map((a) => {
                    const person = peopleById.get(a.personId)
                    if (!person) return null
                    const warning = a.status === 'declined' ? '' : conflictLabel(conflictFor(a.personId, plan, plans, unavailabilities, timeZone))
                    return (
                      <li key={a.id} className="flex items-center gap-2.5">
                        <Avatar person={person} size="sm" />
                        <div className="min-w-0 flex-1">
                          <ReferenceLink permission="people" to={`/people/${person.id}`} className="block truncate text-sm font-medium hover:underline">
                            {fullName(person)}
                          </ReferenceLink>
                          {warning && (
                            <p className="flex items-center gap-1 truncate text-xs text-amber-700">
                              <TriangleAlert className="size-3 shrink-0" /> {warning}
                            </p>
                          )}
                        </div>
                        <select
                          aria-label={`Statut de ${fullName(person)}`}
                          value={a.status}
                          onChange={(e) => setAssignmentStatus(plan.id, a.id, e.target.value as AssignmentStatus)}
                          className={cn('cursor-pointer rounded-full border px-2 py-0.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)', STATUS_STYLE[a.status])}
                        >
                          {(Object.keys(ASSIGNMENT_LABEL) as AssignmentStatus[]).map((s) => (
                            <option key={s} value={s}>
                              {ASSIGNMENT_LABEL[s]}
                            </option>
                          ))}
                        </select>
                        <IconButton aria-label={`Retirer ${fullName(person)}`} className="size-7 hover:text-red-600" onClick={() => unassign(plan.id, a.id)}>
                          <X className="size-3.5" />
                        </IconButton>
                      </li>
                    )
                  })}
                </ul>
              )}
              <OpenPositionControl plan={plan} team={team} position={position} />
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

function PersonPicker({ plan, team, position, onDone }: { plan: Plan; team: Team; position: string; onDone: () => void }) {
  const people = useAppStore((s) => s.people)
  const plans = useAppStore((s) => s.plans)
  const unavailabilities = useAppStore((s) => s.unavailabilities)
  const preferences = useAppStore((s) => s.servicePreferences)
  const timeZone = useAppStore((s) => s.timeZone)
  const assign = useAppStore((s) => s.assign)
  const [query, setQuery] = useState('')

  const busy = useMemo(() => new Map(plan.assignments.map((a) => [a.personId, a.position])), [plan.assignments])

  const candidates = useMemo(() => {
    const q = normalize(query.trim())
    const services = servicesThatMonth(plan, plans, timeZone)
    return people
      .filter((p) => p.status !== 'inactif')
      .filter((p) => !q || normalize(fullName(p)).includes(q))
      .map((p) => {
        const conflict = conflictLabel(conflictFor(p.id, plan, plans, unavailabilities, timeZone))
        const wishes = unmetWishes(preferences.find((x) => x.personId === p.id), plan, services.get(p.id) ?? 0)
        return { p, last: !!conflict || busy.has(p.id), wishes: wishes.length, warnings: [conflict, ...wishes].filter(Boolean) }
      })
      // Free team members first (those it suits before the others), then other free people, then those with a conflict or already on this plan.
      .sort(
        (a, b) =>
          Number(a.last) - Number(b.last) ||
          Number(!!b.p.tags?.includes(team.tag)) - Number(!!a.p.tags?.includes(team.tag)) ||
          a.wishes - b.wishes ||
          byLastName(a.p, b.p),
      )
  }, [people, query, team.tag, plan, plans, unavailabilities, preferences, timeZone, busy])

  return (
    <div>
      <SearchInput className="mb-3" autoFocus placeholder="Rechercher un bénévole…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Rechercher un bénévole" />
      <p className="mb-2 text-xs text-ink-soft">
        La personne recevra une demande <b>en attente</b> de confirmation.
      </p>
      <ul className="-mx-2 max-h-80 overflow-y-auto">
        {candidates.map(({ p, warnings }) => {
          const already = busy.get(p.id)
          return (
            <li key={p.id}>
              <button
                type="button"
                disabled={!!already}
                onClick={() => {
                  assign(plan.id, { personId: p.id, teamId: team.id, position })
                  onDone()
                }}
                className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-2 py-2 text-left transition hover:bg-(--accent)/6 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Avatar person={p} size="sm" />
                <span className="min-w-0 flex-1 basis-32">
                  <span className="block text-sm font-medium">{fullName(p)}</span>
                  {!already &&
                    warnings.map((warning) => (
                      <span key={warning} className="flex items-center gap-1 text-xs text-amber-700">
                        <TriangleAlert className="size-3 shrink-0" /> {warning}
                      </span>
                    ))}
                </span>
                {already ? (
                  <span className="ml-11 text-xs text-ink-soft sm:ml-0">Déjà sur ce plan ({already})</span>
                ) : (
                  p.tags?.includes(team.tag) && <Badge tone="violet" className="whitespace-normal wrap-anywhere">Équipe {team.name}</Badge>
                )}
              </button>
            </li>
          )
        })}
        {candidates.length === 0 && <li className="px-2 py-6 text-center text-sm text-ink-soft">Aucun résultat</li>}
      </ul>
    </div>
  )
}
