import { Send, ArrowRight, CalendarDays, MapPin, Megaphone } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { moduleById } from '../app/modules'
import { AccentZone } from '../components/ui/AccentZone'
import { Card, EmptyCard } from '../components/ui/Card'
import { todayIn } from '../lib/churchTime'
import { addMinutes, cn, formatLongDate, formatTime, isUpcoming, plural } from '../lib/format'
import { AnnouncementCard } from '../modules/announcements/AnnouncementCard'
import { isShownOn } from '../modules/announcements/announcementUtils'
import { EVENT_CATEGORIES, useCalendarEntries } from '../modules/calendar/calendarUtils'
import { useAppStore } from '../store/useAppStore'
import { MyDataCard } from './MyDataCard'
import { OpenForms } from './OpenForms'
import { ScheduleCard } from './ScheduleCard'
import { useMySchedule } from './useMySchedule'
import { useOpenForms } from './useOpenForms'

export function PortalHome() {
  const me = useAppStore((s) => s.people.find((p) => p.id === s.currentUserId))
  const groups = useAppStore((s) => s.groups)
  const openForms = useOpenForms()
  const donationUrl = useAppStore((s) => s.organization.donationUrl)
  const entries = useCalendarEntries()
  const { upcoming } = useMySchedule()
  const announcements = useAppStore((s) => s.announcements)
  const today = todayIn(useAppStore((s) => s.timeZone))
  const shown = announcements.filter((a) => isShownOn(a, today))

  const myGroups = groups.filter((g) => me && g.memberIds.includes(me.id))
  const pending = upcoming.filter((x) => x.assignment.status === 'pending')
  const events = entries.filter((e) => isUpcoming(e.start)).slice(0, 4)

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Bonjour {me?.firstName} 👋</h1>
        <p className="mt-1 text-ink-soft">
          {pending.length > 0
            ? `Vous avez ${plural(pending.length, 'demande')} de service en attente de réponse.`
            : 'Heureux de vous retrouver !'}
        </p>
      </div>

      <Link to="/portal/requests" className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600">
        <Card className="flex items-center gap-4 p-4 transition hover:shadow-md">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700">
            <Send className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-bold">Faire une demande</h2>
            <p className="text-sm text-ink-soft">Contacter un département, suivre mes demandes et consulter les réponses.</p>
          </div>
          <ArrowRight className="size-4 shrink-0 text-ink-soft" aria-hidden />
        </Card>
      </Link>

      <Section title="Annonces" link="/portal/announcements" linkLabel="Proposer une annonce" color="#db2777">
        {shown.length === 0 ? (
          <Link to="/portal/announcements">
            <Card className="flex items-center gap-3 px-4 py-4 text-sm text-ink-soft transition hover:shadow-md">
              <Megaphone className="size-4 text-(--accent)" /> Aucune annonce en ce moment. Vous avez une information à partager ?
            </Card>
          </Link>
        ) : (
          <div className="space-y-3">
            {shown.slice(0, 3).map((a) => (
              <AnnouncementCard key={a.id} announcement={a} />
            ))}
            {shown.length > 3 && (
              <Link to="/portal/announcements" className="block text-center text-sm font-semibold text-(--accent) hover:underline">
                Voir les {shown.length} annonces
              </Link>
            )}
          </div>
        )}
      </Section>

      {openForms.length > 0 && (
        <Section title="Formulaires" color={moduleById('forms').color}>
          <OpenForms />
        </Section>
      )}

      <Section title="Mon prochain service" link="/portal/schedule" linkLabel="Tout mon planning" color="#16a34a">
        {upcoming[0] ? <ScheduleCard item={upcoming[0]} /> : <EmptyCard>Aucun service prévu pour le moment.</EmptyCard>}
      </Section>

      <Section title="Mes groupes" link="/portal/groups" linkLabel="Voir mes groupes" color="#7c3aed">
        {myGroups.length === 0 ? (
          <EmptyCard>Vous ne faites partie d’aucun groupe.</EmptyCard>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {myGroups.slice(0, 4).map((g) => (
              <Link key={g.id} to={`/portal/groups/${g.id}`}>
                <Card className="p-4 transition hover:shadow-md">
                  <div className="font-semibold">{g.name}</div>
                  <div className="mt-0.5 text-sm text-ink-soft">{g.schedule}</div>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </Section>

      <Section title="Prochains événements" color="#0891b2">
        {events.length === 0 ? (
          <EmptyCard>Aucun événement à venir.</EmptyCard>
        ) : (
          <Card>
            <ul className="divide-y divide-line">
              {events.map((e) => (
                <li key={e.id} className="flex items-start gap-3 px-4 py-3">
                  <span className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', EVENT_CATEGORIES[e.category].dot)} />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{e.title}</div>
                    <div className="flex flex-wrap items-center gap-x-2 text-sm text-ink-soft">
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays className="size-3.5" /> {formatLongDate(e.start)}, {formatTime(e.start)}–{formatTime(addMinutes(e.start, e.durationMin))}
                      </span>
                      {e.location && (
                        <span className="inline-flex min-w-0 items-center gap-1">
                          <MapPin className="size-3.5 shrink-0" /> <span className="min-w-0">{e.location}</span>
                        </span>
                    )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Section>

      {donationUrl && (
        <Link
          to="/portal/give"
          className="flex items-center justify-between rounded-2xl bg-linear-to-r from-orange-500 to-amber-500 p-5 text-white shadow-sm transition hover:brightness-105"
        >
          <div>
            <div className="text-lg font-bold">Soutenir la communauté</div>
            <div className="text-sm text-white/90">Faire un don en quelques secondes</div>
          </div>
          <ArrowRight className="size-5" />
        </Link>
      )}

      <MyDataCard />
    </div>
  )
}

function Section({ title, link, linkLabel, color, children }: { title: string; link?: string; linkLabel?: string; color: string; children: ReactNode }) {
  return (
    <AccentZone color={color}>
      <section>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-semibold">{title}</h2>
          {link && (
            <Link to={link} className="text-sm font-semibold text-(--accent) hover:underline">
              {linkLabel}
            </Link>
          )}
        </div>
        {children}
      </section>
    </AccentZone>
  )
}
