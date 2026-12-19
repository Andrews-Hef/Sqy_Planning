import { Search, UserPlus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../../components/ui/Avatar'
import { ASSIGNMENT_LABEL, Badge } from '../../components/ui/Badge'
import { IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { cn, fullName, normalize } from '../../lib/format'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import type { AssignmentStatus, Plan, Team } from '@rassemble/shared'

const STATUS_STYLE: Record<AssignmentStatus, string> = {
  confirmed: 'bg-green-50 text-green-700 border-green-200',
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  declined: 'bg-red-50 text-red-700 border-red-200',
}

/** Volunteer scheduling: one card per team, one row per position. */
export function TeamsPanel({ plan }: { plan: Plan }) {
  const teams = useAppStore((s) => s.teams)
  const [picker, setPicker] = useState<{ team: Team; position: string } | null>(null)

  return (
    <div className="grid gap-4 md:grid-cols-2">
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
  const peopleById = usePeopleById()
  const assignments = plan.assignments.filter((a) => a.teamId === team.id)
  const confirmed = assignments.filter((a) => a.status === 'confirmed').length

  return (
    <Card>
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h3 className="font-semibold">{team.name}</h3>
        <span className="text-sm text-ink-soft">
          {confirmed}/{team.positions.length} confirmés
        </span>
      </div>
      <ul className="divide-y divide-line">
        {team.positions.map((position) => {
          const filled = assignments.filter((a) => a.position === position)
          return (
            <li key={position} className="px-5 py-2.5">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-ink-soft uppercase">{position}</span>
                <button
                  type="button"
                  onClick={() => onAdd(position)}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold text-(--accent) transition hover:bg-(--accent)/10"
                >
                  <UserPlus className="size-3.5" /> Assigner
                </button>
              </div>
              {filled.length === 0 ? (
                <p className="py-1 text-sm text-slate-400 italic">Poste à pourvoir</p>
              ) : (
                <ul className="space-y-1.5">
                  {filled.map((a) => {
                    const person = peopleById.get(a.personId)
                    if (!person) return null
                    return (
                      <li key={a.id} className="flex items-center gap-2.5">
                        <Avatar person={person} size="sm" />
                        <Link to={`/people/${person.id}`} className="flex-1 truncate text-sm font-medium hover:underline">
                          {fullName(person)}
                        </Link>
                        <select
                          aria-label={`Statut de ${fullName(person)}`}
                          value={a.status}
                          onChange={(e) => setAssignmentStatus(plan.id, a.id, e.target.value as AssignmentStatus)}
                          className={cn('cursor-pointer rounded-full border px-2 py-0.5 text-xs font-semibold focus:outline-none', STATUS_STYLE[a.status])}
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
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

function PersonPicker({ plan, team, position, onDone }: { plan: Plan; team: Team; position: string; onDone: () => void }) {
  const people = useAppStore((s) => s.people)
  const assign = useAppStore((s) => s.assign)
  const [query, setQuery] = useState('')

  const busy = useMemo(() => new Map(plan.assignments.map((a) => [a.personId, a.position])), [plan.assignments])

  const candidates = useMemo(() => {
    const q = normalize(query.trim())
    return people
      .filter((p) => p.status !== 'inactif')
      .filter((p) => !q || normalize(fullName(p)).includes(q))
      // Team members first, then alphabetical.
      .sort((a, b) => Number(b.tags.includes(team.tag)) - Number(a.tags.includes(team.tag)) || a.lastName.localeCompare(b.lastName, 'fr'))
  }, [people, query, team.tag])

  return (
    <div>
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
        <Input autoFocus type="search" placeholder="Rechercher un bénévole…" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" aria-label="Rechercher un bénévole" />
      </div>
      <p className="mb-2 text-xs text-ink-soft">
        La personne recevra une demande <b>en attente</b> de confirmation.
      </p>
      <ul className="-mx-2 max-h-80 overflow-y-auto">
        {candidates.map((p) => {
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
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition hover:bg-(--accent)/6 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Avatar person={p} size="sm" />
                <span className="flex-1 text-sm font-medium">{fullName(p)}</span>
                {already ? (
                  <span className="text-xs text-ink-soft">Déjà en service ({already})</span>
                ) : (
                  p.tags.includes(team.tag) && <Badge tone="green">Équipe {team.name}</Badge>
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
