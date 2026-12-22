import { Cake, CalendarCheck, HandHeart, Mail, MapPin, Merge, Pencil, Phone, StickyNote, Trash2, UserX } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Avatar } from '../../components/ui/Avatar'
import { BackLink } from '../../components/ui/BackLink'
import { AssignmentBadge, Badge, MembershipBadge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { Modal } from '../../components/ui/Modal'
import { EmptyState } from '../../components/ui/PageHeader'
import { changesSince } from '../../lib/changes'
import { todayIn } from '../../lib/churchTime'
import { formatDateYear, formatLongDate, fullName, isUpcoming } from '../../lib/format'
import { useHistory } from '../../lib/useHistory'
import { useAppStore } from '../../store/useAppStore'
import type { AssignmentStatus, Person } from '@rassemble/shared'
import { ServicePreferences } from '../services/ServicePreferences'
import { Unavailabilities } from '../services/Unavailabilities'
import { PersonTasksCard } from '../tasks/PersonTasksCard'
import { personRemovalNotice } from '../tasks/taskUtils'
import { AccessCard } from './AccessCard'
import { CustomValuesCard } from './CustomValuesCard'
import { HouseholdCard } from './HouseholdCard'
import { ageOn } from './householdUtils'
import { MergePeopleModal } from './MergePeopleModal'
import { PersonPathwaysCard } from './pathways/PersonPathwaysCard'
import { PersonalDataCard } from './PersonalDataCard'
import { PersonForm } from './PersonForm'

type HistoryEntry =
  | { kind: 'serve'; date: string; planId: string; planTitle: string; label: string; status: AssignmentStatus }
  | { kind: 'checkin'; date: string; eventName: string }

export function PersonDetailPage() {
  const { personId } = useParams()
  const navigate = useNavigate()
  const person = useAppStore((s) => s.people.find((p) => p.id === personId))
  const isMe = useAppStore((s) => s.currentUserId === personId)
  const timeZone = useAppStore((s) => s.timeZone)
  const plans = useAppStore((s) => s.plans)
  const teams = useAppStore((s) => s.teams)
  const checkIns = useAppStore((s) => s.checkIns)
  const allGroups = useAppStore((s) => s.groups)
  const updatePerson = useAppStore((s) => s.updatePerson)
  const removePerson = useAppStore((s) => s.removePerson)
  const { ready, error, retry } = useHistory(person && `people/${person.id}`)
  /** The fiche as it was when the form opened. */
  const [editing, setEditing] = useState<Person | null>(null)
  const [merging, setMerging] = useState(false)

  const history = useMemo<HistoryEntry[]>(() => {
    if (!personId) return []
    const teamName = new Map(teams.map((t) => [t.id, t.name]))
    const serve: HistoryEntry[] = plans.flatMap((plan) =>
      plan.assignments
        .filter((a) => a.personId === personId)
        .map((a) => ({
          kind: 'serve' as const,
          date: plan.date,
          planId: plan.id,
          planTitle: plan.title,
          label: `${a.position} · ${teamName.get(a.teamId) ?? ''}`,
          status: a.status,
        })),
    )
    const attended: HistoryEntry[] = checkIns
      .filter((c) => c.personId === personId)
      .map((c) => ({ kind: 'checkin' as const, date: c.date, eventName: c.eventName }))
    return [...serve, ...attended].sort((a, b) => b.date.localeCompare(a.date))
  }, [plans, teams, checkIns, personId])

  if (!person) {
    return (
      <Card>
        <EmptyState icon={<UserX className="size-6" />} title="Personne introuvable" page>
          <Link to="/people" className="font-semibold text-(--accent) hover:underline">
            Retour à l’annuaire
          </Link>
        </EmptyState>
      </Card>
    )
  }

  const groups = allGroups.filter((g) => g.memberIds.includes(person.id))
  const upcoming = history.filter((h) => h.kind === 'serve' && isUpcoming(h.date)).reverse()
  const past = history.filter((h) => !isUpcoming(h.date))
  const servedCount = past.filter((h) => h.kind === 'serve').length
  const attendedCount = past.filter((h) => h.kind === 'checkin').length

  const remove = () => {
    if (confirm(`Supprimer ${fullName(person)} de l’annuaire ? Ses affectations seront retirées.${personRemovalNotice(useAppStore.getState(), person.id)}`)) {
      removePerson(person.id)
      navigate('/people')
    }
  }

  return (
    <>
      <BackLink to="/people">Personnes</BackLink>

      {/* Profile header */}
      <Card className="mb-6 overflow-hidden">
        <div className="h-20 bg-linear-to-r from-(--accent)/15 via-(--accent)/5 to-transparent" />
        <div className="-mt-10 flex flex-wrap items-end gap-4 px-6 pb-5">
          <Avatar person={person} size="xl" className="ring-4 ring-white" />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold tracking-tight">{fullName(person)}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <MembershipBadge status={person.status} />
              {person.tags?.map((t) => (
                <Badge key={t}>{t}</Badge>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setEditing(person)}>
              <Pencil className="size-4" /> Modifier
            </Button>
            <Button variant="secondary" onClick={() => setMerging(true)}>
              <Merge className="size-4" /> Fusionner
            </Button>
            {/* Deleting their own fiche would remove their access: refused by the API. */}
            {!isMe && (
              <Button variant="danger" onClick={remove} aria-label="Supprimer">
                <Trash2 className="size-4" />
              </Button>
            )}
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Coordonnées" />
            <dl className="space-y-3 px-5 py-4 text-sm">
              <Info icon={<Mail />} label="E-mail">
                {person.email ? (
                  <a href={`mailto:${person.email}`} className="text-(--accent) hover:underline">
                    {person.email}
                  </a>
                ) : (
                  '—'
                )}
              </Info>
              <Info icon={<Phone />} label="Téléphone">
                {person.phone || '—'}
              </Info>
              <Info icon={<MapPin />} label="Adresse">
                {person.address || person.city ? (
                  <>
                    {person.address}
                    {person.address && <br />}
                    {person.city}
                  </>
                ) : (
                  '—'
                )}
              </Info>
              <Info icon={<Cake />} label="Naissance">
                {person.birthdate ? `${formatDateYear(person.birthdate)} (${ageOn(person.birthdate, todayIn(timeZone))} ans)` : '—'}
              </Info>
              <Info icon={<CalendarCheck />} label="Arrivé(e) le">
                {person.joinedAt ? formatDateYear(person.joinedAt) : '—'}
              </Info>
            </dl>
          </Card>

          <CustomValuesCard personId={person.id} />

          <HouseholdCard key={`foyer-${person.id}`} person={person} />

          <AccessCard key={person.id} person={person} />

          <Card>
            <CardHeader title="Indisponibilités" subtitle="Jours où cette personne ne peut pas servir." />
            <div className="px-5 py-4">
              <Unavailabilities key={person.id} personId={person.id} />
            </div>
          </Card>

          <Card>
            <CardHeader title="Préférences de service" subtitle="Prises en compte quand une célébration propose des bénévoles." />
            <div className="px-5 py-4">
              <ServicePreferences key={person.id} personId={person.id} />
            </div>
          </Card>

          {groups.length > 0 && (
            <Card>
              <CardHeader title="Groupes" />
              <ul className="divide-y divide-line">
                {groups.map((g) => (
                  <li key={g.id}>
                    <Link to={`/groups/${g.id}`} className="flex items-center justify-between gap-2 px-5 py-3 text-sm hover:bg-slate-50">
                      <span className="font-medium">{g.name}</span>
                      {g.leaderId === person.id && <Badge tone="violet">Responsable</Badge>}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {person.notes && (
            <Card>
              <CardHeader title="Notes" />
              <p className="flex gap-2 px-5 py-4 text-sm text-ink-soft">
                <StickyNote className="mt-0.5 size-4 shrink-0 text-amber-500" />
                <span className="min-w-0 break-words whitespace-pre-line">{person.notes}</span>
              </p>
            </Card>
          )}

          <PersonalDataCard key={`donnees-${person.id}`} person={person} />
        </div>

        <div className="space-y-6 lg:col-span-2">
          <div className="grid grid-cols-2 gap-4">
            <Stat label="Présences enregistrées" value={ready ? attendedCount : '…'} />
            <Stat label="Fois au service" value={servedCount} />
          </div>

          <PersonTasksCard key={`taches-${person.id}`} person={person} />

          <PersonPathwaysCard key={`parcours-${person.id}`} person={person} />

          {upcoming.length > 0 && (
            <Card>
              <CardHeader title="Prochains services" subtitle="Affectations à venir" />
              <ul className="divide-y divide-line">
                {upcoming.map((h, i) =>
                  h.kind === 'serve' ? (
                    <li key={i} className="flex items-center gap-3 px-5 py-3 text-sm">
                      <div className="flex-1">
                        <Link to={`/services/plans/${h.planId}`} className="font-semibold hover:underline">
                          {h.planTitle}
                        </Link>
                        <div className="text-ink-soft">
                          {formatLongDate(h.date)} · {h.label}
                        </div>
                      </div>
                      <AssignmentBadge status={h.status} />
                    </li>
                  ) : null,
                )}
              </ul>
            </Card>
          )}

          <Card>
            <CardHeader title="Historique de participation" />
            {!ready ? (
              <HistoryPending error={error} retry={retry} />
            ) : past.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-ink-soft">Aucune participation enregistrée pour le moment.</p>
            ) : (
              <ol className="relative px-5 py-4">
                {past.map((h, i) => (
                  <li key={i} className="relative flex gap-3 pb-4 last:pb-0">
                    {i < past.length - 1 && <span className="absolute top-8 bottom-0 left-[15px] w-px bg-line" aria-hidden />}
                    <span
                      className={
                        h.kind === 'serve'
                          ? 'flex size-8 shrink-0 items-center justify-center rounded-full bg-green-50 text-green-600'
                          : 'flex size-8 shrink-0 items-center justify-center rounded-full bg-(--accent)/10 text-(--accent)'
                      }
                    >
                      {h.kind === 'serve' ? <HandHeart className="size-4" /> : <CalendarCheck className="size-4" />}
                    </span>
                    <div className="pt-1 text-sm">
                      {h.kind === 'serve' ? (
                        <>
                          <span className="font-semibold">A servi</span> — {h.label}
                          <div className="text-ink-soft">
                            <Link to={`/services/plans/${h.planId}`} className="hover:underline">
                              {h.planTitle}
                            </Link>{' '}
                            · {formatLongDate(h.date)}
                          </div>
                        </>
                      ) : (
                        <>
                          <span className="font-semibold">Présent(e)</span> — {h.eventName}
                          <div className="text-ink-soft">{formatLongDate(h.date)}</div>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>

      <MergePeopleModal key={`fusion-${person.id}`} person={person} open={merging} onClose={() => setMerging(false)} />

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={`Modifier ${fullName(person)}`} size="lg">
        {editing && (
          <PersonForm
            initial={editing}
            onCancel={() => setEditing(null)}
            onSubmit={async (draft, customValues) => {
              await updatePerson(editing.id, changesSince<Omit<Person, 'id'>>(editing, draft), customValues)
              setEditing(null)
            }}
          />
        )}
      </Modal>
    </>
  )
}

function Info({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 text-slate-400 [&>svg]:size-4">{icon}</span>
      <div>
        <dt className="text-xs text-ink-soft">{label}</dt>
        <dd className="text-ink">{children}</dd>
      </div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <Card className="px-5 py-4">
      <div className="text-2xl font-bold">{value}</div>
      <div className="text-sm text-ink-soft">{label}</div>
    </Card>
  )
}
