import { useAccess } from '../../app/useAccess'
import type { EventCategory, ServiceType, Team, TemplateItem } from '@rassemble/shared'
import { ArrowDown, ArrowUp, CalendarClock, Clock, ListOrdered, Pencil, Plus, Trash2, Users, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { CheckboxChips } from '../../components/ui/CheckboxChips'
import { ChoiceOptions } from '../../components/ui/ChoiceOptions'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Select } from '../../components/ui/Field'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { Modal } from '../../components/ui/Modal'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { api } from '../../lib/api'
import { changesSince } from '../../lib/changes'
import { useChoices } from '../../lib/choices'
import { byLastName, cn, fullName, plural } from '../../lib/format'
import { PERMISSION_LABELS } from '../../lib/permissions'
import { useIsAdmin } from '../../store/useAuthStore'
import { usePastPlans } from '../../lib/useHistory'
import { useSave } from '../../lib/useSave'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { withLossConfirmed } from '../forms/formUtils'
import { assignmentCount } from './planUtils'
import { ServicesNav } from './ServicesNav'

export function ServicesSetupPage() {
  // How many plans a type has, and whether a team has volunteers, count the past ones.
  const { ready, error, retry } = usePastPlans()
  return (
    <>
      <ServicesNav />
      <PageHeader title="Équipes et types" subtitle="Les sortes de cultes de l’église, leurs modèles de déroulé et les équipes qui y servent" />
      {ready ? (
        <div className="space-y-6">
          <TypesCard />
          <TeamsCard />
        </div>
      ) : (
        <HistoryPending error={error} retry={retry} />
      )}
    </>
  )
}

// ─── Service types ────────────────────────────────────────────────────────

function TypesCard() {
  const serviceTypes = useAppStore((s) => s.serviceTypes)
  const teams = useAppStore((s) => s.teams)
  const plans = useAppStore((s) => s.plans)
  const moveServiceType = useAppStore((s) => s.moveServiceType)
  const removeServiceType = useAppStore((s) => s.removeServiceType)
  const category = useChoices('eventCategories')
  const { error: moveError, saving: moving, save: move } = useSave()
  const [editing, setEditing] = useState<ServiceType | 'new' | null>(null)
  const [error, setError] = useState('')

  const remove = async (type: ServiceType) => {
    setError('')
    if (!confirm(`Supprimer le type « ${type.name} » ?`)) return
    try {
      await withLossConfirmed((loss) => removeServiceType(type.id, loss), confirm)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <Card>
      <CardHeader
        title="Types de culte"
        subtitle="Chaque plan appartient à un type. Un nouveau plan reprend le modèle de déroulé de son type, et propose le premier de cette liste."
        action={
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus className="size-4" /> Nouveau type
          </Button>
        }
      />
      {(error || moveError) && <ErrorMessage className="mx-5 mt-4">{error || moveError}</ErrorMessage>}
      {serviceTypes.length === 0 ? (
        <EmptyState icon={<CalendarClock className="size-6" />} title="Aucun type de culte">
          Créez par exemple « Culte » ou « Soirée de prière ».
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {serviceTypes.map((type, i) => {
            const typeTeams = teams.filter((t) => t.serviceTypeIds.includes(type.id))
            const planCount = plans.filter((p) => p.serviceTypeId === type.id).length
            return (
              <li key={type.id} className="flex flex-wrap items-start gap-3 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{type.name}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-soft">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="size-3.5" /> {type.defaultWeekday !== undefined && `${WEEKDAYS[type.defaultWeekday]}, `}
                      {type.defaultTime.replace(':', 'h')}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <ListOrdered className="size-3.5" /> {type.template.length ? `Modèle de ${type.template.length} éléments` : 'Pas de modèle'}
                    </span>
                    <span>
                      {plural(planCount, 'plan')}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className={cn('size-2.5 shrink-0 rounded-full', category(type.category).dot)} /> {category(type.category).name}
                    </span>
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {typeTeams.length ? typeTeams.map((t) => <Badge key={t.id} className="whitespace-normal wrap-anywhere">{t.name}</Badge>) : <span className="text-xs text-amber-700">Aucune équipe</span>}
                  </div>
                </div>
                <div className="flex gap-1">
                  <IconButton aria-label={`Monter ${type.name}`} title="Monter" disabled={moving || i === 0} onClick={() => void move(() => moveServiceType(type.id, -1))}>
                    <ArrowUp className="size-4" />
                  </IconButton>
                  <IconButton aria-label={`Descendre ${type.name}`} title="Descendre" disabled={moving || i === serviceTypes.length - 1} onClick={() => void move(() => moveServiceType(type.id, 1))}>
                    <ArrowDown className="size-4" />
                  </IconButton>
                  <IconButton aria-label={`Modifier ${type.name}`} onClick={() => setEditing(type)}>
                    <Pencil className="size-4" />
                  </IconButton>
                  <IconButton aria-label={`Supprimer ${type.name}`} className="hover:text-red-600" onClick={() => void remove(type)}>
                    <Trash2 className="size-4" />
                  </IconButton>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Nouveau type de culte' : 'Modifier le type'} size="lg">
        {editing && <TypeForm type={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />}
      </Modal>
    </Card>
  )
}

/** By number, as in ServiceType.defaultWeekday. */
const WEEKDAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']
const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0]

/** `type`: as it was when the form opened. */
export function TypeForm({ type, onDone }: { type?: ServiceType; onDone: () => void }) {
  const teams = useAppStore((s) => s.teams)
  const categories = useAppStore((s) => s.eventCategories)
  const addServiceType = useAppStore((s) => s.addServiceType)
  const updateServiceType = useAppStore((s) => s.updateServiceType)
  const [name, setName] = useState(type?.name ?? '')
  const [defaultTime, setDefaultTime] = useState(type?.defaultTime ?? '10:30')
  const [defaultWeekday, setDefaultWeekday] = useState(type?.defaultWeekday)
  const [category, setCategory] = useState<EventCategory>(type?.category ?? 'culte')
  const [template, setTemplate] = useState<TemplateItem[]>(type?.template ?? [])
  const [openedTeamIds] = useState(() => (type ? teams.filter((t) => t.serviceTypeIds.includes(type.id)) : teams).map((t) => t.id).sort())
  const [teamIds, setTeamIds] = useState(openedTeamIds)
  const { error, saving, save } = useSave()
  const loading = useSave()

  /** Nothing is saved before the form is. */
  const putSabbathTemplate = async () => {
    if (template.length && !confirm('Remplacer le modèle de ce type par la trame du sabbat ?')) return
    await loading.save(async () => {
      setTemplate(await api.serviceTypes.sabbathTemplate())
      setDefaultTime('09:30')
      setDefaultWeekday(6)
    })
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !defaultTime) return
    const input = { name: name.trim(), defaultTime, defaultWeekday, category, template }
    if (await save((id) => (type ? updateServiceType(type.id, changesSince({ ...type, teamIds: openedTeamIds }, { ...input, teamIds: [...teamIds].sort() })) : addServiceType(input, teamIds, id)))) onDone()
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Nom" className="sm:col-span-3">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required placeholder="Culte" />
        </Field>
        <Field label="Jour habituel">
          <Select value={defaultWeekday ?? ''} onChange={(e) => setDefaultWeekday(e.target.value === '' ? undefined : Number(e.target.value))}>
            <option value="">Pas de jour fixe</option>
            {MONDAY_FIRST.map((day) => (
              <option key={day} value={day}>
                {WEEKDAYS[day]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Heure habituelle">
          <Input type="time" value={defaultTime} onChange={(e) => setDefaultTime(e.target.value)} required />
        </Field>
        <Field label="Catégorie dans l’agenda">
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            <ChoiceOptions choices={categories} value={category} />
          </Select>
        </Field>
      </div>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Équipes qui servent sur ce type</legend>
        {teams.length === 0 ? (
          <p className="text-sm text-ink-soft">Aucune équipe pour l’instant.</p>
        ) : (
          <CheckboxChips choices={teams} selected={teamIds} onChange={setTeamIds} />
        )}
      </fieldset>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-sm font-medium">Modèle de déroulé</span>
          {template.length > 0 && (
            <button type="button" className="text-xs font-semibold text-red-700 hover:underline" onClick={() => setTemplate([])}>
              Vider le modèle
            </button>
          )}
        </div>
        {template.length === 0 ? (
          <p className="rounded-xl bg-(--accent)/5 px-3 py-2 text-sm text-ink-soft">
            Pas de modèle : les nouveaux plans partiront d’un déroulé vide. Pour en créer un, préparez un plan puis choisissez « Enregistrer comme modèle ».
          </p>
        ) : (
          <ol className="max-h-64 divide-y divide-line overflow-y-auto rounded-xl border border-line text-sm">
            {template.map((it, i) => (
              <li key={i} className={it.kind === 'header' ? 'flex items-center gap-2 bg-(--accent)/5 px-3 py-1.5' : 'flex items-center gap-2 px-3 py-1.5'}>
                <span className={it.kind === 'header' ? 'flex-1 text-xs font-bold text-ink-soft' : 'flex-1 truncate'}>{it.title}</span>
                {it.kind !== 'header' && <span className="text-xs text-ink-soft tabular-nums">{it.durationMin} min</span>}
                <IconButton aria-label={`Retirer « ${it.title} » du modèle`} className="size-6" onClick={() => setTemplate((t) => t.filter((_, j) => j !== i))}>
                  <X className="size-3.5" />
                </IconButton>
              </li>
            ))}
          </ol>
        )}
        <Button size="sm" variant="secondary" className="mt-3" disabled={loading.saving} onClick={() => void putSabbathTemplate()}>
          <ListOrdered className="size-4" /> Mettre la trame du sabbat
        </Button>
        <p className="mt-1.5 text-xs text-ink-soft">École du sabbat à 9 h 30, puis culte à 11 h. Le jour et l’heure habituels sont réglés avec. Les cultes déjà préparés ne changent pas.</p>
        {loading.error && <ErrorMessage className="mt-2">{loading.error}</ErrorMessage>}
      </div>

      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onDone}>
          Annuler
        </Button>
        <Button type="submit" disabled={!name.trim() || saving}>
          {type ? 'Enregistrer' : 'Créer le type'}
        </Button>
      </div>
    </form>
  )
}

// ─── Teams ────────────────────────────────────────────────────────────────

function TeamsCard() {
  const { full, can } = useAccess()
  const teams = useAppStore((s) => s.teams)
  const serviceTypes = useAppStore((s) => s.serviceTypes)
  const plans = useAppStore((s) => s.plans)
  const removeTeam = useAppStore((s) => s.removeTeam)
  const peopleById = usePeopleById()
  const [editing, setEditing] = useState<Team | 'new' | null>(null)
  const { error, saving, save } = useSave()
  const typeName = new Map(serviceTypes.map((t) => [t.id, t.name]))

  /** Asked again, with their number, when assignments or open positions would go with it. */
  const remove = (team: Team) => {
    if (confirm(`Supprimer l’équipe « ${team.name} » ?`)) void save(() => withLossConfirmed((loss) => removeTeam(team.id, loss), confirm))
  }

  return (
    <Card>
      <CardHeader
        title="Équipes"
        subtitle="Une équipe par rôle (louange, technique, accueil…), avec ses postes. Elle apparaît sur les plans des types où elle sert."
        action={(full || teams.length > 0) && (
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus className="size-4" /> Nouvelle équipe
          </Button>
        )}
      />
      {error && <ErrorMessage className="mx-5 mt-4">{error}</ErrorMessage>}
      {teams.length === 0 ? (
        <EmptyState icon={<Users className="size-6" />} title="Aucune équipe">
          {full ? 'Créez vos équipes de bénévoles et leurs postes.' : 'Un super-administrateur doit créer la première équipe et son étiquette.'}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {teams.map((team) => {
            const leader = team.leaderId ? peopleById.get(team.leaderId) : undefined
            // Its volunteers would go with it: refused by the API without the planning.
            const kept = !can('planning') && assignmentCount(plans, team.id) > 0
            return (
              <li key={team.id} className="flex flex-wrap items-start gap-3 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{team.name}</p>
                  <p className="mt-0.5 text-sm text-ink-soft">
                    {leader ? `Responsable : ${fullName(leader)}` : 'Pas de responsable'} · {plural(team.positions.length, 'poste')}
                  </p>
                  <p className="mt-1 text-sm">{team.positions.join(' · ') || <span className="text-amber-700">Aucun poste</span>}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {team.serviceTypeIds.length ? (
                      team.serviceTypeIds.map((id) => (
                        <Badge key={id} tone="violet" className="whitespace-normal wrap-anywhere">
                          {typeName.get(id) ?? id}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-xs text-amber-700">Ne sert sur aucun type</span>
                    )}
                  </div>
                  {kept && <p className="mt-2 text-xs text-ink-soft">Des bénévoles y sont affectés : la supprimer demande aussi le droit « {PERMISSION_LABELS.planning} ».</p>}
                </div>
                <div className="flex gap-1">
                  <IconButton aria-label={`Modifier ${team.name}`} onClick={() => setEditing(team)}>
                    <Pencil className="size-4" />
                  </IconButton>
                  <IconButton aria-label={`Supprimer ${team.name}`} disabled={kept || saving} className="hover:text-red-600" onClick={() => remove(team)}>
                    <Trash2 className="size-4" />
                  </IconButton>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Nouvelle équipe' : 'Modifier l’équipe'} size="lg">
        {editing && <TeamForm team={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />}
      </Modal>
    </Card>
  )
}

/** `team`: as it was when the form opened. */
export function TeamForm({ team, onDone }: { team?: Team; onDone: () => void }) {
  const serviceTypes = useAppStore((s) => s.serviceTypes)
  const people = useAppStore((s) => s.people)
  const addTeam = useAppStore((s) => s.addTeam)
  const updateTeam = useAppStore((s) => s.updateTeam)
  const [name, setName] = useState(team?.name ?? '')
  const full = useIsAdmin()
  const teams = useAppStore((s) => s.teams)
  const [tag, setTag] = useState(team?.tag ?? '')
  const [leaderId, setLeaderId] = useState(team?.leaderId ?? '')
  const [positions, setPositions] = useState<string[]>(team?.positions.length ? team.positions : [''])
  const [openedTypeIds] = useState(() => [...(team?.serviceTypeIds ?? serviceTypes.map((t) => t.id))].sort())
  const [serviceTypeIds, setServiceTypeIds] = useState(openedTypeIds)
  const { error, setError, saving, save } = useSave()

  const sortedPeople = [...people].filter((p) => p.status !== 'inactif').sort(byLastName)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const clean = positions.map((p) => p.trim()).filter(Boolean)
    if (!name.trim()) return setError('Le nom est obligatoire.')
    if (new Set(clean.map((p) => p.toLowerCase())).size !== clean.length) return setError('Deux postes portent le même nom.')
    const input = { name: name.trim(), tag: tag.trim() || name.trim(), positions: clean, leaderId: leaderId || undefined, serviceTypeIds: [...serviceTypeIds].sort() }
    if (await save((id) => (team ? updateTeam(team.id, changesSince<Omit<Team, 'id'>>({ ...team, serviceTypeIds: openedTypeIds }, input)) : addTeam(input, id)))) onDone()
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Nom">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required placeholder="Louange" />
        </Field>
        <Field label="Responsable">
          <Select value={leaderId} onChange={(e) => setLeaderId(e.target.value)}>
            <option value="">— Aucun —</option>
            {sortedPeople.map((p) => (
              <option key={p.id} value={p.id}>
                {fullName(p)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Étiquette des membres de l’équipe">
        {full ? (
          <Input value={tag} onChange={(e) => setTag(e.target.value)} maxLength={80} placeholder={name || 'Louange'} />
        ) : (
          <Select value={tag} onChange={(e) => setTag(e.target.value)} required>
            <option value="">Choisir une étiquette d’équipe existante</option>
            {[...new Set(teams.map((t) => t.tag))].sort().map((t) => <option key={t} value={t}>{t}</option>)}
          </Select>
        )}
        <span className="mt-1 block text-xs text-ink-soft">Les personnes qui ont cette étiquette sur leur fiche sont proposées en premier pour les postes de l’équipe.</span>
      </Field>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Postes</legend>
        <ul className="space-y-2">
          {positions.map((p, i) => (
            <li key={i} className="flex gap-2">
              <Input
                aria-label={`Poste ${i + 1}`}
                value={p}
                maxLength={80}
                placeholder="Ex. Guitare, Son, Accueil entrée…"
                onChange={(e) => setPositions((list) => list.map((x, j) => (j === i ? e.target.value : x)))}
              />
              <IconButton aria-label={`Retirer le poste ${i + 1}`} onClick={() => setPositions((list) => (list.length > 1 ? list.filter((_, j) => j !== i) : ['']))}>
                <X className="size-4" />
              </IconButton>
            </li>
          ))}
        </ul>
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => setPositions((list) => [...list, ''])}>
          <Plus className="size-4" /> Ajouter un poste
        </Button>
        {team && <p className="mt-1 text-xs text-ink-soft">Retirer un poste ne supprime pas les personnes déjà prévues dessus : elles restent visibles sur leurs plans.</p>}
      </fieldset>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Sert sur</legend>
        <CheckboxChips choices={serviceTypes} selected={serviceTypeIds} onChange={setServiceTypeIds} />
      </fieldset>

      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onDone}>
          Annuler
        </Button>
        <Button type="submit" disabled={!name.trim() || saving}>
          {team ? 'Enregistrer' : 'Créer l’équipe'}
        </Button>
      </div>
    </form>
  )
}
