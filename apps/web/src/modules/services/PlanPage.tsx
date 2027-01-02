import { BookmarkPlus, CalendarX, Check, ClipboardList, Clock, Download, ListOrdered, Music, Pencil, Trash2, Users } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { BackLink } from '../../components/ui/BackLink'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { EmptyState } from '../../components/ui/PageHeader'
import { Tabs } from '../../components/ui/Tabs'
import { cn, formatDuration, formatLongDate, formatTime } from '../../lib/format'
import { useAccess } from '../../app/useAccess'
import { usePastPlans } from '../../lib/useHistory'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { deletionNotice } from '../calendar/headcountUtils'
import { LiveLink } from './LiveLink'
import { OrderOfService } from './OrderOfService'
import { PlanChartsModal } from './PlanChartsModal'
import { PlanFormModal } from './PlanFormModal'
import { PlanLyricsModal } from './PlanLyricsModal'
import { assignmentsNotice, isBeforePlans, staffing, totalDuration } from './planUtils'
import { RunSheetModal } from './RunSheetModal'
import { TeamsPanel } from './TeamsPanel'

const TABS = [
  { id: 'order', label: 'Déroulé', icon: ListOrdered },
  { id: 'teams', label: 'Équipes', icon: Users },
] as const

export function PlanPage() {
  const { can } = useAccess()
  const { planId } = useParams()
  const navigate = useNavigate()
  const plan = useAppStore((s) => s.plans.find((p) => p.id === planId))
  const teams = useAppStore((s) => s.teams)
  const serviceType = useAppStore((s) => s.serviceTypes.find((t) => t.id === plan?.serviceTypeId))
  const headcounts = useAppStore((s) => s.headcounts)
  const removePlan = useAppStore((s) => s.removePlan)
  const saveTemplate = useAppStore((s) => s.saveTemplate)
  const [tab, setTab] = useState<'order' | 'teams'>('order')
  const [editing, setEditing] = useState(false)
  const [lyrics, setLyrics] = useState(false)
  const [charts, setCharts] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [templateSaved, setTemplateSaved] = useState(false)
  const { error, saving, save } = useSave()
  // An old plan, or one not received: read them all, as those of its month tell who already serves.
  const history = usePastPlans(useAppStore((s) => !plan || isBeforePlans(plan.date, s.plansSince, s.timeZone)))

  if (!history.ready) return <HistoryPending error={history.error} retry={history.retry} />
  if (!plan) {
    return (
      <Card>
        <EmptyState icon={<CalendarX className="size-6" />} title="Plan introuvable" page>
          <Link to="/services" className="font-semibold text-(--accent) hover:underline">
            Retour aux cultes
          </Link>
        </EmptyState>
      </Card>
    )
  }

  const { needed, confirmed, pending, declined } = staffing(plan, teams)

  /** The order of service (without who leads each item, nor what is projected) becomes the template of this plan's type. */
  const asTemplate = async () => {
    if (!serviceType) return
    const replace = serviceType.template.length > 0 ? ` Il remplacera le modèle actuel (${serviceType.template.length} éléments).` : ''
    if (!confirm(`Enregistrer ce déroulé comme modèle de « ${serviceType.name} » ? Les prochains plans de ce type partiront de ce déroulé.${replace}`)) return
    const items = plan.items.map(({ kind, title, durationMin, description, songId, posture, role, needs, technicalNotes }) => ({ kind, title, durationMin, description, songId, posture, role, needs, technicalNotes }))
    setTemplateSaved(await save(() => saveTemplate(serviceType.id, items)))
  }

  const remove = async () => {
    if (!confirm(`Supprimer le plan « ${plan.title} » du ${formatLongDate(plan.date)} ?${assignmentsNotice(plan)}${deletionNotice(headcounts, plan.id)}`)) return
    if (await save(() => removePlan(plan.id))) navigate('/services')
  }

  return (
    <>
      <BackLink to="/services">Cultes</BackLink>

      <Card className="mb-6 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-(--accent)">{serviceType?.name}</div>
            <h1 className="mt-1 text-3xl font-bold tracking-tight">{plan.title}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 text-ink-soft">
              <span>{formatLongDate(plan.date)}</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="size-4" /> {formatTime(plan.date)} · {formatDuration(totalDuration(plan))}
              </span>
              {plan.series && <span className="min-w-0">{plan.series}</span>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <LiveLink plan={plan} />
            {can('teams') && <Button variant="secondary" onClick={asTemplate} disabled={!serviceType || plan.items.length === 0 || saving} title="Les prochains plans de ce type partiront de ce déroulé">
              {templateSaved ? <Check className="size-4 text-green-600" /> : <BookmarkPlus className="size-4" />}
              {templateSaved ? 'Modèle enregistré' : 'Enregistrer comme modèle'}
            </Button>}
            <Button variant="secondary" onClick={() => setSheet(true)}>
              <ClipboardList className="size-4" /> Fiche technique
            </Button>
            <Button variant="secondary" onClick={() => setLyrics(true)}>
              <Download className="size-4" /> Paroles des chants
            </Button>
            <Button variant="secondary" onClick={() => setCharts(true)}>
              <Music className="size-4" /> Accords
            </Button>
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil className="size-4" /> Modifier
            </Button>
            <Button variant="danger" onClick={remove} disabled={saving} aria-label="Supprimer le plan">
              <Trash2 className="size-4" />
            </Button>
          </div>
        </div>

        {error && <ErrorMessage className="mt-4">{error}</ErrorMessage>}

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Kpi label="Postes" value={needed} />
          <Kpi label="Confirmés" value={confirmed} className="text-green-600" />
          <Kpi label="En attente" value={pending} className="text-amber-600" />
          <Kpi label="Refusés" value={declined} className="text-red-600" />
        </div>
      </Card>

      <Tabs label="Plan" tabs={TABS} value={tab} onChange={setTab} look="segmented">
        {tab === 'order' ? <OrderOfService plan={plan} /> : <TeamsPanel plan={plan} />}
      </Tabs>

      <PlanFormModal open={editing} onClose={() => setEditing(false)} plan={plan} />
      <PlanLyricsModal open={lyrics} onClose={() => setLyrics(false)} plan={plan} />
      <RunSheetModal open={sheet} onClose={() => setSheet(false)} plan={plan} technical />
      <PlanChartsModal open={charts} onClose={() => setCharts(false)} plan={plan} />
    </>
  )
}

function Kpi({ label, value, className }: { label: string; value: number; className?: string }) {
  return (
    <div className="rounded-2xl bg-(--accent)/5 px-4 py-3">
      <div className={cn('text-xl font-bold', className)}>{value}</div>
      <div className="text-xs text-ink-soft">{label}</div>
    </div>
  )
}
