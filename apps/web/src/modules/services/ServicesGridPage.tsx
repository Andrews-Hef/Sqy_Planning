import type { AssignmentStatus, Plan } from '@rassemble/shared'
import { CalendarX, Check, CircleDashed, Clock, DoorOpen, TriangleAlert, X, type LucideIcon } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ASSIGNMENT_LABEL } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { Select } from '../../components/ui/Field'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { cn, formatLongDate, formatTime, fullName } from '../../lib/format'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { buildGrid, GRID_WEEKS, plansWithin, vacancies, type GridCell } from './gridUtils'
import { conflictFor, conflictLabel, seatsLeftLabel, staffing } from './planUtils'
import { ServicesNav } from './ServicesNav'

/** Icon and text style of each status: the shape alone is enough to tell them apart. */
const STATUS: Record<AssignmentStatus, { icon: LucideIcon; className: string }> = {
  confirmed: { icon: Check, className: 'text-green-700' },
  pending: { icon: Clock, className: 'text-amber-700' },
  declined: { icon: X, className: 'text-red-700' },
}

const STICKY_COLUMN = 'sticky left-0 border-r border-b border-line text-left'

/** Several weeks at a glance: positions in rows, upcoming plans in columns. */
export function ServicesGridPage() {
  const plans = useAppStore((s) => s.plans)
  const teams = useAppStore((s) => s.teams)
  const serviceTypes = useAppStore((s) => s.serviceTypes)
  const openPositions = useAppStore((s) => s.openPositions)
  const timeZone = useAppStore((s) => s.timeZone)
  // Kept in the address, so that coming back from a plan finds the same view.
  const [params, setParams] = useSearchParams()
  const weeks = GRID_WEEKS.find((w) => String(w) === params.get('semaines')) ?? GRID_WEEKS[0]
  const type = serviceTypes.find((t) => t.id === params.get('type'))
  const typeId = type?.id ?? ''

  const setParam = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )

  const columns = useMemo(() => plansWithin(plans, weeks, timeZone, typeId), [plans, weeks, timeZone, typeId])
  const grid = useMemo(() => buildGrid(columns, teams, openPositions), [columns, teams, openPositions])
  const missing = useMemo(() => vacancies(grid), [grid])

  return (
    <>
      <ServicesNav />
      <PageHeader title="Grille" subtitle="Les équipes sur les prochaines semaines" />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Select aria-label="Période" value={weeks} onChange={(e) => setParam('semaines', e.target.value)} className="w-auto">
          {GRID_WEEKS.map((w) => (
            <option key={w} value={w}>
              {w} semaines
            </option>
          ))}
        </Select>
        <Select aria-label="Type de célébration" value={typeId} onChange={(e) => setParam('type', e.target.value)} className="w-auto max-w-full">
          <option value="">Tous les types</option>
          {serviceTypes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      </div>

      <Legend />

      {grid.length === 0 ? (
        <Card>
          <EmptyState icon={<CalendarX className="size-6" />} title={columns.length === 0 ? 'Aucune célébration sur cette période' : 'Aucune équipe concernée'}>
            {columns.length === 0
              ? 'Choisissez une période plus longue ou un autre type de célébration.'
              : 'Aucune équipe ne sert sur ces célébrations. Réglez-les dans « Équipes et types ».'}
          </EmptyState>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          {/* Only this box scrolls: dates stay on top, positions on the left. "relative" keeps the sr-only texts inside it. */}
          <div role="region" aria-label="Grille des équipes" tabIndex={0} className="relative max-h-[75vh] overflow-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--accent)">
            <table className="border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <th scope="col" className={cn(STICKY_COLUMN, 'top-0 z-20 w-28 min-w-28 bg-white px-3 py-2 align-bottom text-xs font-semibold text-ink-soft sm:w-44 sm:min-w-44')}>
                    Poste
                  </th>
                  {columns.map((plan) => (
                    <PlanHeader key={plan.id} plan={plan} toFill={missing.get(plan.id) ?? 0} typeName={type ? undefined : serviceTypes.find((t) => t.id === plan.serviceTypeId)?.name} />
                  ))}
                </tr>
              </thead>
              {grid.map(({ team, rows }) => (
                <tbody key={team.id}>
                  <tr>
                    <th scope="rowgroup" className={cn(STICKY_COLUMN, 'z-[5] bg-[color-mix(in_srgb,var(--accent)_8%,white)] px-3 py-1.5 font-semibold')}>
                      {team.name}
                    </th>
                    <td colSpan={columns.length} className="border-b border-line bg-(--accent)/8" />
                  </tr>
                  {rows.map((row) => (
                    <tr key={row.position}>
                      <th scope="row" className={cn(STICKY_COLUMN, 'z-[5] bg-white px-3 py-2 align-top font-medium break-words')}>
                        {row.position}
                        {row.removed && <span className="block text-xs font-normal text-ink-soft">(poste retiré de l’équipe)</span>}
                      </th>
                      {row.cells.map((cell) => (
                        <td key={cell.plan.id} className="h-px border-b border-line p-0 align-top">
                          <Cell cell={cell} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        </Card>
      )}
    </>
  )
}

/** Column header: the celebration, how many are confirmed, and the link to its plan. */
function PlanHeader({ plan, toFill, typeName }: { plan: Plan; toFill: number; typeName?: string }) {
  const teams = useAppStore((s) => s.teams)
  const { needed, confirmed } = staffing(plan, teams)
  return (
    <th scope="col" className="sticky top-0 z-10 w-44 min-w-44 border-b border-line bg-white p-0 text-left align-top font-normal">
      <Link to={`/services/plans/${plan.id}`} className="block px-3 py-2 hover:bg-(--accent)/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--accent)">
        <span className="block text-xs font-semibold text-(--accent)">
          {formatLongDate(plan.date)}, {formatTime(plan.date)}
        </span>
        <span className="block font-semibold">{plan.title}</span>
        {typeName && <span className="block text-xs text-ink-soft">{typeName}</span>}
        <span className="block text-xs text-ink-soft">
          {confirmed}/{needed} confirmés{toFill > 0 && `, ${toFill} à pourvoir`}
        </span>
      </Link>
    </th>
  )
}

function Cell({ cell: { plan, applicable, assignments, vacant, openSeats } }: { cell: GridCell }) {
  const plans = useAppStore((s) => s.plans)
  const unavailabilities = useAppStore((s) => s.unavailabilities)
  const timeZone = useAppStore((s) => s.timeZone)
  const peopleById = usePeopleById()

  if (!applicable) {
    return (
      <div className="px-3 py-2 text-ink-soft">
        <span aria-hidden>–</span>
        <span className="sr-only">Poste non prévu</span>
      </div>
    )
  }

  return (
    // The column header is the keyboard way to the plan: no need for one tab stop per cell.
    <Link to={`/services/plans/${plan.id}`} tabIndex={-1} className={cn('block h-full space-y-1.5 px-3 py-2 hover:bg-(--accent)/8', vacant && 'bg-(--accent)/5')}>
      {assignments.map((a) => {
        const person = peopleById.get(a.personId)
        if (!person) return null
        const { icon: Icon, className } = STATUS[a.status]
        const warning = a.status === 'declined' ? '' : conflictLabel(conflictFor(a.personId, plan, plans, unavailabilities, timeZone))
        return (
          <span key={a.id} className="block">
            <span className="flex items-start gap-1.5">
              <Icon aria-hidden className={cn('mt-0.5 size-4 shrink-0', className)} />
              <span className={cn('min-w-0 break-words', a.status === 'declined' && 'text-ink-soft line-through')}>{fullName(person)}</span>
              <span className="sr-only">({ASSIGNMENT_LABEL[a.status]})</span>
            </span>
            {warning && (
              <span className="mt-0.5 flex items-start gap-1.5 text-xs text-amber-800">
                <TriangleAlert aria-hidden className="mx-0.5 size-3 shrink-0 translate-y-0.5" />
                <span className="min-w-0 break-words">{warning}</span>
              </span>
            )}
          </span>
        )
      })}
      {vacant && (
        <span className="flex items-center gap-1.5 text-ink-soft italic">
          <CircleDashed aria-hidden className="size-4 shrink-0" /> À pourvoir
        </span>
      )}
      {openSeats !== undefined && (
        <span className="flex items-start gap-1.5 text-xs font-medium text-(--accent)">
          <DoorOpen aria-hidden className="mx-px size-3.5 shrink-0" /> Ouvert, {seatsLeftLabel(openSeats)}
        </span>
      )}
    </Link>
  )
}

function Legend() {
  return (
    <ul aria-label="Légende" className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
      {(Object.keys(STATUS) as AssignmentStatus[]).map((s) => {
        const { icon: Icon, className } = STATUS[s]
        return (
          <li key={s} className="flex items-center gap-1">
            <Icon aria-hidden className={cn('size-3.5', className)} /> {ASSIGNMENT_LABEL[s]}
          </li>
        )
      })}
      <li className="flex items-center gap-1">
        <CircleDashed aria-hidden className="size-3.5" /> À pourvoir
      </li>
      <li className="flex items-center gap-1">
        <DoorOpen aria-hidden className="size-3.5 text-(--accent)" /> Ouvert aux inscriptions
      </li>
      <li className="flex items-center gap-1">
        <TriangleAlert aria-hidden className="size-3.5 text-amber-800" /> Conflit
      </li>
    </ul>
  )
}
