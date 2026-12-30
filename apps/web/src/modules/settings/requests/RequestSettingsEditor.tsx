import type { RequestCircuit, RequestDepartment, RequestSettings } from '@rassemble/shared'
import { Check, GitBranch, Layers, Plus, TriangleAlert, UsersRound } from 'lucide-react'
import { useState } from 'react'
import { BackLink } from '../../../components/ui/BackLink'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card, EmptyCard } from '../../../components/ui/Card'
import { ErrorMessage } from '../../../components/ui/ErrorMessage'
import { PageHeader } from '../../../components/ui/PageHeader'
import { SearchInput } from '../../../components/ui/SearchInput'
import { Tabs } from '../../../components/ui/Tabs'
import { byName, cn, fullName, normalize, plural } from '../../../lib/format'
import { exceedsRequestSize } from '../../../lib/requestSize'
import { useSave } from '../../../lib/useSave'
import { useAppStore, usePeopleById } from '../../../store/useAppStore'
import { withLossConfirmed } from '../../forms/formUtils'
import { CircuitEditor } from './CircuitEditor'
import { DepartmentEditor } from './DepartmentEditor'
import { accessChanges, activeRecipients, editSettings, hasChanges, rebaseDraft, REQUEST_LIMITS, settingsChanges, settingsProblem, type SettingsDraft } from './requestSettingsRules'
import { requestTemplates } from './templates'

type Tab = 'departments' | 'circuits'

interface DirectoryItem {
  id: string
  name: string
  detail: string
  status?: { label: string; tone: 'amber' | 'green' | 'slate' }
}

function SettingsDirectory({ items, selected, onSelect, query, onSearch, create, label, full }: {
  items: DirectoryItem[]
  selected?: string
  onSelect: (id: string) => void
  query: string
  onSearch: (query: string) => void
  create: () => void
  label: string
  full: boolean
}) {
  const visible = [...items].sort(byName).filter((item) => normalize(item.name).includes(normalize(query.trim())))
  return (
    <Card className="min-w-0 overflow-hidden">
      <div className="space-y-3 p-3">
        <Button className="w-full" disabled={full} onClick={create}><Plus className="size-4" aria-hidden /> Ajouter un {label}</Button>
        <SearchInput aria-label={`Rechercher un ${label}`} placeholder="Rechercher…" value={query} onChange={(e) => onSearch(e.target.value)} />
        {full && <p className="text-xs text-ink-soft">Nombre maximal atteint.</p>}
      </div>
      {visible.length ? (
        <ul className="max-h-80 divide-y divide-line overflow-y-auto border-t border-line lg:max-h-[65vh]">
          {visible.map((item) => (
            <li key={item.id}>
              <button type="button" className={cn('block w-full border-l-3 border-transparent px-3 py-3 text-left hover:bg-(--accent)/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--accent)', selected === item.id && 'border-l-(--accent) bg-(--accent)/5')}
                aria-current={selected === item.id ? 'true' : undefined} onClick={() => onSelect(item.id)}>
                <span className="block text-sm font-semibold break-words">{item.name.trim() || `Nouveau ${label}`}</span>
                <span className="mt-1 flex flex-wrap items-center gap-1.5">
                  {item.status && <Badge tone={item.status.tone}>{item.status.label}</Badge>}
                  <span className="text-xs text-ink-soft">{item.detail}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="px-3 pb-4 text-sm text-ink-soft">{items.length ? 'Aucun résultat.' : `Aucun ${label} pour l’instant.`}</p>}
    </Card>
  )
}

/** A single draft allows an administrator to configure departments, circuits and dependencies together. */
export function RequestSettingsEditor({ settings }: { settings: RequestSettings }) {
  const [draft, setDraft] = useState<SettingsDraft>()
  const [tab, setTab] = useState<Tab>('departments')
  const [departmentId, setDepartmentId] = useState<string>()
  const [circuitId, setCircuitId] = useState<string>()
  const [departmentSearch, setDepartmentSearch] = useState('')
  const [circuitSearch, setCircuitSearch] = useState('')
  const [saved, setSaved] = useState(false)
  const accounts = useAppStore((s) => s.accounts)
  const peopleById = usePeopleById()
  const saveSettings = useAppStore((s) => s.saveRequestSettings)
  const { save, error, setError, saving } = useSave()
  // Follows what others save elsewhere. When they changed the same thing, the draft stays as it is, with what it started from.
  const rebased = draft && rebaseDraft(draft, settings)
  const conflict = Boolean(draft && !rebased)
  const activeDraft = rebased ?? draft
  const dirty = Boolean(activeDraft && hasChanges(activeDraft))
  const value = activeDraft?.value ?? settings
  const problem = settingsProblem(value) ?? (activeDraft && exceedsRequestSize(settingsChanges(activeDraft)) ? 'Trop de changements à la fois : enregistrez-les en plusieurs fois.' : undefined)
  const warnings = activeDraft && dirty ? accessChanges(activeDraft.base, value) : []
  const recipientAccounts = accounts.map((account) => {
    const person = peopleById.get(account.personId)
    return {
      id: account.id,
      name: person ? fullName(person) : account.email,
      email: account.email,
      active: account.status === 'active',
    }
  }).sort(byName)
  const activeIds = new Set(recipientAccounts.filter((account) => account.active).map((account) => account.id))
  const selectedDepartment = value.departments.find((department) => department.id === departmentId) ?? [...value.departments].sort(byName)[0]
  const selectedCircuit = value.circuits.find((circuit) => circuit.id === circuitId) ?? [...value.circuits].sort(byName)[0]

  const edit = (update: (current: RequestSettings) => RequestSettings) => {
    setDraft(editSettings(activeDraft, settings, update))
    setSaved(false)
    setError('')
  }
  const changeDepartment = (updated: RequestDepartment) => edit((current) => ({ ...current, departments: current.departments.map((department) => department.id === updated.id ? updated : department) }))
  const changeCircuit = (updated: RequestCircuit) => edit((current) => ({ ...current, circuits: current.circuits.map((circuit) => circuit.id === updated.id ? updated : circuit) }))
  const addDepartment = () => {
    const id = crypto.randomUUID()
    edit((current) => ({ ...current, departments: [...current.departments, { id, name: '', recipientIds: [] }] }))
    setDepartmentId(id)
    setDepartmentSearch('')
  }
  const addCircuit = () => {
    const id = crypto.randomUUID()
    edit((current) => ({ ...current, circuits: [...current.circuits, { id, name: '', description: '', enabled: false, steps: [] }] }))
    setCircuitId(id)
    setCircuitSearch('')
  }
  const reset = () => {
    if (dirty && !window.confirm('Abandonner les modifications non enregistrées et reprendre les réglages actuels ?')) return
    setDraft(undefined)
    setSaved(false)
    setError('')
  }
  const submit = async () => {
    if (saving || conflict || !activeDraft || !dirty || problem) return
    if (warnings.length && !window.confirm(`${warnings.join('\n\n')}\n\nEnregistrer ces changements ?`)) return
    await save(async () => {
      // Giving up when told which open requests would be cut off: the draft stays.
      if (!(await withLossConfirmed((loss) => saveSettings(settingsChanges(activeDraft), loss), (question) => window.confirm(question)))) return
      setDraft(undefined)
      setSaved(true)
    })
  }

  return (
    <div className="mx-auto max-w-5xl">
      <BackLink to="/settings">Réglages</BackLink>
      <PageHeader title="Demandes aux départements" subtitle="Configurez les destinataires, les formulaires et les circuits de validation du portail membre." />
      {!value.departments.length && !value.circuits.length && !settings.departments.length && !settings.circuits.length && (
        <Card className="mb-5 flex flex-wrap items-start gap-4 bg-(--accent)/5 p-4 sm:p-5">
          <Layers className="size-7 shrink-0 text-(--accent)" aria-hidden />
          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <h2 className="font-semibold">Démarrer avec des modèles proposés</h2>
              <p className="mt-1 text-sm text-ink-soft">Ajoutez des départements et des circuits prêts à personnaliser. Tous les circuits sont en brouillon et les départements restent sans destinataire. Vous pourrez choisir leurs responsables et vérifier leurs questions avant activation.</p>
            </div>
            <Button variant="secondary" disabled={saving} onClick={() => edit((current) => ({ ...current, ...requestTemplates() }))}><Plus className="size-4" aria-hidden /> Ajouter les modèles proposés</Button>
          </div>
        </Card>
      )}
      <fieldset disabled={saving} className="min-w-0">
        <legend className="sr-only">Modifier les réglages des demandes</legend>
        <Tabs<Tab> label="Réglages des demandes" value={tab} onChange={setTab} tabs={[
          { id: 'departments', label: 'Départements', count: value.departments.length, icon: UsersRound },
          { id: 'circuits', label: 'Circuits', count: value.circuits.length, icon: GitBranch },
        ]}>
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
            {tab === 'departments' ? (
              <>
                <SettingsDirectory label="département" query={departmentSearch} onSearch={setDepartmentSearch} create={addDepartment} full={value.departments.length >= REQUEST_LIMITS.departments}
                  selected={selectedDepartment?.id} onSelect={setDepartmentId} items={value.departments.map((department) => {
                    const count = activeRecipients(department, activeIds).length
                    return { id: department.id, name: department.name, detail: plural(count, 'destinataire actif', 'destinataires actifs'), status: count ? undefined : { label: 'À attribuer', tone: 'amber' } }
                  })} />
                {selectedDepartment ? <DepartmentEditor key={selectedDepartment.id} department={selectedDepartment} accounts={recipientAccounts} circuits={value.circuits} onChange={changeDepartment}
                  onRemove={() => edit((current) => ({ ...current, departments: current.departments.filter((department) => department.id !== selectedDepartment.id) }))} /> : <EmptyCard>Ajoutez un département pour désigner les personnes chargées de ses demandes.</EmptyCard>}
              </>
            ) : (
              <>
                <SettingsDirectory label="circuit" query={circuitSearch} onSearch={setCircuitSearch} create={addCircuit} full={value.circuits.length >= REQUEST_LIMITS.circuits}
                  selected={selectedCircuit?.id} onSelect={setCircuitId} items={value.circuits.map((circuit) => ({ id: circuit.id, name: circuit.name, detail: plural(circuit.steps.length, 'étape'), status: { label: circuit.enabled ? 'Activé' : 'Brouillon', tone: circuit.enabled ? 'green' : 'slate' } }))} />
                {selectedCircuit ? <CircuitEditor key={selectedCircuit.id} circuit={selectedCircuit} departments={value.departments} activeIds={activeIds} onChange={changeCircuit}
                  onRemove={() => edit((current) => ({ ...current, circuits: current.circuits.filter((circuit) => circuit.id !== selectedCircuit.id) }))} /> : <EmptyCard>Ajoutez un circuit pour définir les parcours proposés aux membres.</EmptyCard>}
              </>
            )}
          </div>
        </Tabs>
      </fieldset>
      <Card className="mt-5 space-y-3 p-4 sm:p-5">
        {conflict && (
          <ErrorMessage>Quelqu’un d’autre a modifié ou retiré un élément que vous modifiez aussi. Vos modifications sont conservées sur cette page. Rechargez les réglages actuels après avoir vérifié votre brouillon.</ErrorMessage>
        )}
        {problem && <ErrorMessage>{problem}</ErrorMessage>}
        {error && <ErrorMessage>{error}</ErrorMessage>}
        {warnings.length > 0 && (
          <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <ul className="space-y-1">{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-ink-soft" role="status">
            {saved && !dirty ? <span className="inline-flex items-center gap-1 text-green-700"><Check className="size-4" aria-hidden /> Réglages enregistrés</span> : dirty ? 'Modifications non enregistrées' : 'Réglages à jour'}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" disabled={!dirty || saving} onClick={reset}>{conflict ? 'Recharger les réglages' : 'Annuler les modifications'}</Button>
            <Button disabled={!dirty || Boolean(conflict) || Boolean(problem) || saving} onClick={() => void submit()}>{saving ? 'Enregistrement…' : 'Enregistrer les réglages'}</Button>
          </div>
        </div>
      </Card>
    </div>
  )
}
