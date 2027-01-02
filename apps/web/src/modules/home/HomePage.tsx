import { ArrowRight, CalendarClock, Hourglass, UserPlus, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAccess } from '../../app/useAccess'
import { colorOf, MODULES, type ModuleId } from '../../app/modules'
import { Avatar } from '../../components/ui/Avatar'
import { AssignmentBadge } from '../../components/ui/Badge'
import { Card, CardHeader } from '../../components/ui/Card'
import { SabbathCard } from '../../components/SabbathCard'
import { accentStyle } from '../../lib/accent'
import { formatDateYear, formatLongDate, formatTime, fullName, isUpcoming, plural } from '../../lib/format'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { InactiveNotice } from '../people/InactiveNotice'
import { staffing } from '../services/planUtils'
import { AccountRequestsNotice } from '../settings/accountRequests/AccountRequestsNotice'
import { PrivateReportsNotice } from '../settings/privateReports/PrivateReportsNotice'
import { MyTasksCard } from '../tasks/MyTasksCard'

export function HomePage() {
  const { can, full } = useAccess()
  const people = useAppStore((s) => s.people)
  const plans = useAppStore((s) => s.plans)
  const teams = useAppStore((s) => s.teams)
  const peopleById = usePeopleById()

  const upcoming = plans.filter((p) => isUpcoming(p.date))
  const next = upcoming[0]
  const pendingTotal = upcoming.reduce((n, p) => n + p.assignments.filter((a) => a.status === 'pending').length, 0)
  const visitors = people
    .filter((p) => p.status === 'visiteur')
    .sort((a, b) => (b.joinedAt ?? '').localeCompare(a.joinedAt ?? ''))
  const active = people.filter((p) => p.status !== 'inactif').length

  const hour = new Date().getHours()
  const greeting = hour < 18 ? 'Bonjour' : 'Bonsoir'

  return (
    <>
      <div className="mb-8">
        <p className="text-sm font-semibold text-ink-soft">{formatLongDate(new Date().toISOString())}</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight">{greeting}</h1>
        <p className="mt-1 text-ink-soft">Voici ce qui se passe dans votre communauté cette semaine.</p>
      </div>

      <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi module="people" icon={<Users />} label="Personnes actives" value={active} to="/people" />
        <Kpi module="people" icon={<UserPlus />} label="Nouveaux visiteurs" value={visitors.length} to="/people" />
        <Kpi module="services" icon={<CalendarClock />} label="Cultes à venir" value={upcoming.length} to="/services" />
        <Kpi module="services" icon={<Hourglass />} label="Réponses en attente" value={pendingTotal} to="/services" />
      </div>

      {full && <AccountRequestsNotice className="mb-8" />}
      <PrivateReportsNotice className="mb-8" />

      <div className="mb-8 empty:hidden" style={accentStyle(colorOf('calendar'))}>
        <SabbathCard />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {next && (
          <Card className="lg:col-span-2" style={accentStyle(colorOf('services'))}>
            <CardHeader
              title="Prochain culte"
              subtitle={`${formatLongDate(next.date)} · ${formatTime(next.date)}`}
              action={
                <Link to={`/services/plans/${next.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-(--accent) hover:underline">
                  Ouvrir le plan <ArrowRight className="size-4" />
                </Link>
              }
            />
            <div className="px-5 py-4">
              <div className="text-lg font-semibold">{next.title}</div>
              {next.series && <div className="text-sm text-ink-soft">{next.series}</div>}
              {(() => {
                const { needed, confirmed, pending } = staffing(next, teams)
                return (
                  <p className="mt-3 text-sm text-ink-soft">
                    <b className="text-green-700">{confirmed}</b> confirmés · <b className="text-amber-700">{pending}</b> en attente ·{' '}
                    {plural(Math.max(0, needed - confirmed - pending), 'poste', 'postes')} à pourvoir
                  </p>
                )
              })()}
              <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {next.assignments.slice(0, 8).map((a) => {
                  const p = peopleById.get(a.personId)
                  if (!p) return null
                  return (
                    <li key={a.id} className="flex items-center gap-2.5 rounded-2xl border border-line px-3 py-2">
                      <Avatar person={p} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{fullName(p)}</div>
                        <div className="truncate text-xs text-ink-soft">{a.position}</div>
                      </div>
                      <AssignmentBadge status={a.status} />
                    </li>
                  )
                })}
              </ul>
              {next.assignments.length > 8 && (
                <p className="mt-2 text-xs text-ink-soft">+ {plural(next.assignments.length - 8, 'autre affectation', 'autres affectations')}</p>
              )}
            </div>
          </Card>
        )}

        <Card style={accentStyle(colorOf('people'))}>
          <CardHeader title="Nouveaux visiteurs" subtitle="À accueillir et à recontacter" />
          <ul className="divide-y divide-line">
            {visitors.map((p) => (
              <li key={p.id}>
                <Link to={`/people/${p.id}`} className="flex items-center gap-3 px-5 py-3 transition hover:bg-(--accent)/4">
                  <Avatar person={p} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{fullName(p)}</div>
                    <div className="text-xs text-ink-soft">{p.joinedAt && `Première visite le ${formatDateYear(p.joinedAt)}`}</div>
                  </div>
                </Link>
              </li>
            ))}
            {visitors.length === 0 && <li className="px-5 py-6 text-center text-sm text-ink-soft">Aucun visiteur récent</li>}
          </ul>
        </Card>
      </div>

      {full && <InactiveNotice className="mt-6" />}

      <MyTasksCard className="mt-6" />

      <h2 className="mt-10 mb-3 font-semibold">Modules</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {MODULES.filter((m) => m.id !== 'home' && (m.id !== 'giving' || can('giving'))).map((m) => (
          <Link
            key={m.id}
            to={m.path}
            style={accentStyle(m.color)}
            className="group rounded-3xl bg-white p-4 shadow-clay transition hover:-translate-y-0.5"
          >
            <span className="mb-3 flex size-10 items-center justify-center rounded-xl accent-fill text-white shadow-clay-color">
              <m.icon className="size-5" />
            </span>
            <div className="font-semibold">{m.label}</div>
            <div className="mt-0.5 text-xs text-ink-soft">{m.description}</div>
            {!m.ready && <div className="mt-2 text-[11px] font-semibold text-ink-soft">Bientôt disponible</div>}
          </Link>
        ))}
      </div>
    </>
  )

}

function Kpi({ module, icon, label, value, to }: { module: ModuleId; icon: ReactNode; label: string; value: number; to: string }) {
  return (
    <Link to={to} style={accentStyle(colorOf(module))} className="group">
      <Card className="flex items-center gap-4 px-5 py-4 transition group-hover:-translate-y-0.5">
        <span className="flex size-11 items-center justify-center rounded-xl accent-fill text-white shadow-clay-color [&>svg]:size-5">{icon}</span>
        <div>
          <div className="text-2xl font-bold">{value}</div>
          <div className="text-sm text-ink-soft">{label}</div>
        </div>
      </Card>
    </Link>
  )
}
