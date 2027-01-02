import { Cake, CalendarCheck, HandHeart, Mail, MapPin, Merge, Pencil, Phone, Trash2 } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Avatar } from '../../components/ui/Avatar'
import { BackLink } from '../../components/ui/BackLink'
import { AssignmentBadge, Badge, MembershipBadge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { useAccess } from '../../app/useAccess'
import { colorOf } from '../../app/modules'
import { accentStyle } from '../../lib/accent'
import { Card, CardHeader } from '../../components/ui/Card'
import { DateTile } from '../../components/ui/DateTile'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { Modal } from '../../components/ui/Modal'
import { Tabs } from '../../components/ui/Tabs'
import { changesSince } from '../../lib/changes'
import { todayIn } from '../../lib/churchTime'
import { formatDateYear, formatLongDate, formatTime, fullName, plural } from '../../lib/format'
import { useHistory } from '../../lib/useHistory'
import { useAppStore } from '../../store/useAppStore'
import type { Person } from '@rassemble/shared'
import { ServicePreferences } from '../services/ServicePreferences'
import { Unavailabilities } from '../services/Unavailabilities'
import { PersonTasksCard } from '../tasks/PersonTasksCard'
import { personRemovalNotice } from '../tasks/taskUtils'
import { AccessCard } from './AccessCard'
import { CustomValuesCard } from './CustomValuesCard'
import { HouseholdCard } from './HouseholdCard'
import { ageOn } from './householdUtils'
import { MergePeopleModal } from './MergePeopleModal'
import { participation, participationSummary } from './participation'
import { PersonNotesCard } from './pastoral/PersonNotesCard'
import { PersonPathwaysCard } from './pathways/PersonPathwaysCard'
import { PersonalDataCard } from './PersonalDataCard'
import { PersonForm } from './PersonForm'
import { PersonNotFound } from './PersonNotFound'

const TABS = [
  { id: 'overview', label: 'Aperçu' },
  { id: 'service', label: 'Service' },
  { id: 'followup', label: 'Suivi' },
  { id: 'access', label: 'Accès et données' },
] as const

export function PersonDetailPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('overview')
  const { can } = useAccess()
  const { personId } = useParams()
  const navigate = useNavigate()
  const isMe = useAppStore((s) => s.currentUserId === personId)
  const timeZone = useAppStore((s) => s.timeZone)
  const plans = useAppStore((s) => s.plans)
  const teams = useAppStore((s) => s.teams)
  const checkIns = useAppStore((s) => s.checkIns)
  const allGroups = useAppStore((s) => s.groups)
  const updatePerson = useAppStore((s) => s.updatePerson)
  const removePerson = useAppStore((s) => s.removePerson)
  /** The fiche as it was when the form opened. */
  const [editing, setEditing] = useState<Person | null>(null)
  const saved = useAppStore((s) => s.people.find((p) => p.id === personId))
  // Deleted by someone else during the typing: the form stays, so that nothing typed disappears.
  const person = saved ?? (editing?.id === personId ? editing : undefined)
  const personHistory = useHistory(saved && `people/${saved.id}`)
  const { ready, error, retry } = personHistory
  const tasksHistory = useHistory(saved && 'tasks')
  const [merging, setMerging] = useState(false)

  const history = useMemo(() => (personId ? participation(personId, plans, teams, checkIns) : []), [plans, teams, checkIns, personId])

  if (!person) return <PersonNotFound />

  const groups = allGroups.filter((g) => g.memberIds.includes(person.id))
  const { upcoming, past, servedCount, attendedCount } = participationSummary(history)

  /** The question asked first counts all the tasks and follow-ups. */
  const canRemove = tasksHistory.ready && ready

  const remove = () => {
    if (!canRemove) return
    if (confirm(`Supprimer ${fullName(person)} de l’annuaire ? Ses affectations et ses inscriptions aux événements seront retirées, et ses demandes aux départements supprimées, comme ses éventuelles notes de suivi pastoral et ses éventuelles conversations privées, aussi pour l’autre personne. Ses éventuels dons resteront, sans son nom.${personRemovalNotice(useAppStore.getState(), person.id)}`)) {
      removePerson(person.id)
      navigate('/people')
    }
  }

  return (
    <>
      <BackLink to="/people">Personnes</BackLink>

      <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-4">
        <Avatar person={person} size="lg" />
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="text-3xl font-bold tracking-tight">{fullName(person)}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <MembershipBadge status={person.status} />
            {person.tags?.map((t) => (
              <Badge key={t} className="bg-white shadow-clay-sm">
                {t}
              </Badge>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setEditing(person)}>
            <Pencil className="size-4" /> Modifier
          </Button>
          <Button variant="secondary" onClick={() => setMerging(true)}>
            <Merge className="size-4" /> Fusionner
          </Button>
          {/* Deleting their own fiche would remove their access: refused by the API. */}
          {!isMe && (
            <Button variant="danger" disabled={!canRemove} onClick={remove} aria-label="Supprimer">
              <Trash2 className="size-4" />
            </Button>
          )}
        </div>
      </div>

      <Tabs label={`Fiche de ${fullName(person)}`} tabs={TABS} value={tab} onChange={setTab}>
        {/* Every part stays mounted: a date or a note being typed is still there on the way back. */}
        <div hidden={tab !== 'overview'} className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:order-2">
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
                  {person.phone ? (
                    <a href={`tel:${person.phone.replace(/[^+\d]/g, '')}`} className="text-(--accent) hover:underline">
                      {person.phone}
                    </a>
                  ) : (
                    '—'
                  )}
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

            <HouseholdCard key={`foyer-${person.id}`} person={person} />

            <CustomValuesCard personId={person.id} />
          </div>
          <div className="space-y-6 lg:col-span-2">
            {person.notes && (
              <Card>
                <CardHeader title="Remarques" />
                <p className="px-5 py-4 text-sm break-words whitespace-pre-line">{person.notes}</p>
              </Card>
            )}

            {upcoming.length > 0 ? (
              <Card style={accentStyle(colorOf('services'))}>
                <CardHeader title="Prochains services" />
                <ul className="divide-y divide-line">
                  {upcoming.map((h, i) =>
                    h.kind === 'serve' ? (
                      <li key={i} className="flex items-center gap-3 px-5 py-3 text-sm">
                        <DateTile date={h.date} />
                        <div className="min-w-0 flex-1">
                          <Link to={`/services/plans/${h.planId}`} className="font-semibold hover:underline">
                            {h.planTitle}
                          </Link>
                          <div className="text-ink-soft">{h.label}</div>
                          <div className="text-ink-soft">À {formatTime(h.date)}</div>
                        </div>
                        <AssignmentBadge status={h.status} />
                      </li>
                    ) : null,
                  )}
                </ul>
              </Card>
            ) : (
              <Card style={accentStyle(colorOf('services'))}>
                <CardHeader title="Prochains services" />
                <p className="px-5 py-6 text-sm text-ink-soft">Aucun service prévu.</p>
              </Card>
            )}

            {groups.length > 0 && (
              <Card style={accentStyle(colorOf('groups'))}>
                <CardHeader title="Groupes" />
                <ul className="divide-y divide-line">
                  {groups.map((g) => (
                    <li key={g.id}>
                      <Link to={`/groups/${g.id}`} className="flex items-center justify-between gap-2 px-5 py-3 text-sm hover:bg-(--accent)/5">
                        <span className="min-w-0 font-medium">{g.name}</span>
                        {g.leaderId === person.id && <Badge tone="violet">Responsable</Badge>}
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        </div>

        <div hidden={tab !== 'service'} style={accentStyle(colorOf('services'))} className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Card>
              <CardHeader title="Historique de participation" subtitle={ready ? `${plural(servedCount, 'fois', 'fois')} au service, ${plural(attendedCount, 'présence enregistrée', 'présences enregistrées')}` : undefined} />
              {!ready ? (
                <HistoryPending error={error} retry={retry} />
              ) : past.length === 0 ? (
                <p className="px-5 py-8 text-center text-sm text-ink-soft">Aucune participation enregistrée pour le moment.</p>
              ) : (
                <ol className="relative px-5 py-4">
                  {past.map((h, i) => (
                    <li key={i} className="relative flex gap-3 pb-4 last:pb-0">
                      {i < past.length - 1 && <span className="absolute top-8 bottom-0 left-[15px] w-px bg-line" aria-hidden />}
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-(--accent)/10 text-(--accent)">
                        {h.kind === 'serve' ? <HandHeart className="size-4" /> : <CalendarCheck className="size-4" />}
                      </span>
                      <div className="min-w-0 pt-1 text-sm">
                        {h.kind === 'serve' ? (
                          <>
                            <span className="font-semibold">A servi</span>, {h.label}
                            <div className="text-ink-soft">
                              <Link to={`/services/plans/${h.planId}`} className="hover:underline">
                                {h.planTitle}
                              </Link>{' '}
                              · {formatLongDate(h.date)}
                            </div>
                          </>
                        ) : (
                          <>
                            <span className="font-semibold">Présent(e)</span>, {h.eventName}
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
          <div className="space-y-6">
            <Card>
              <CardHeader title="Indisponibilités" subtitle="Jours où cette personne ne peut pas servir." />
              <div className="px-5 py-4">
                <Unavailabilities key={person.id} personId={person.id} />
              </div>
            </Card>

            <Card>
              <CardHeader title="Préférences de service" subtitle="Prises en compte quand un culte propose des bénévoles." />
              <div className="px-5 py-4">
                <ServicePreferences key={person.id} personId={person.id} />
              </div>
            </Card>
          </div>
        </div>

        <div hidden={tab !== 'followup'} className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          {can('pastoral') && !isMe && <PersonNotesCard key={`notes-${person.id}`} person={person} />}
          <PersonTasksCard key={`taches-${person.id}`} person={person} history={tasksHistory} />
          <PersonPathwaysCard key={`parcours-${person.id}`} person={person} history={personHistory} />
        </div>

        <div hidden={tab !== 'access'} className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          <AccessCard key={person.id} person={person} tasksReady={tasksHistory.ready} />
          <PersonalDataCard key={`donnees-${person.id}`} person={person} />
        </div>
      </Tabs>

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
      <div className="min-w-0">
        <dt className="text-xs text-ink-soft">{label}</dt>
        <dd className="text-ink">{children}</dd>
      </div>
    </div>
  )
}
