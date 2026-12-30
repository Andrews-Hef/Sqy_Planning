import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { colorOf, moduleById, type ModuleId } from '../app/modules'
import { SabbathCard } from '../components/SabbathCard'
import { AccentZone } from '../components/ui/AccentZone'
import { Card, EmptyCard } from '../components/ui/Card'
import { DateTile } from '../components/ui/DateTile'
import { LinkCard } from '../components/ui/LinkCard'
import { accentStyle } from '../lib/accent'
import { todayIn } from '../lib/churchTime'
import { addMinutes, formatTime, isUpcoming, plural } from '../lib/format'
import { AnnouncementCard } from '../modules/announcements/AnnouncementCard'
import { isShownOn } from '../modules/announcements/announcementUtils'
import { useCalendarEntries } from '../modules/calendar/calendarUtils'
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
  const next = upcoming.find((x) => x.assignment.status === 'confirmed')
  const events = entries.filter((e) => isUpcoming(e.start)).slice(0, 4)

  return (
    <div className="space-y-9">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Bonjour {me?.firstName}</h1>
        {/* Said again after each answer: the card just answered leaves the first list. */}
        <p className="mt-1 text-ink-soft" aria-live="polite">
          {pending.length > 0 ? `${plural(pending.length, 'service attend', 'services attendent')} votre réponse.` : upcoming.length > 0 && 'Vous avez répondu à toutes les demandes de service.'}
        </p>
      </div>

      {pending.length > 0 && (
        <Section module="services" title="À vous de répondre" link={pending.length > 2 ? '/portal/schedule' : undefined} linkLabel={`Voir les ${pending.length} demandes`}>
          <div className="space-y-3">
            {pending.slice(0, 2).map((x) => (
              <ScheduleCard key={x.assignment.id} item={x} />
            ))}
          </div>
        </Section>
      )}

      {(next || pending.length === 0) && (
        <Section module="services" title="Mon prochain service" link="/portal/schedule" linkLabel="Tout mon planning">
          {next ? <ScheduleCard key={next.assignment.id} item={next} /> : <EmptyCard>Aucun service prévu pour le moment.</EmptyCard>}
        </Section>
      )}

      <div className="empty:hidden" style={accentStyle(colorOf('calendar'))}>
        <SabbathCard />
      </div>

      {openForms.length > 0 && (
        <Section module="forms" title="Formulaires">
          <OpenForms />
        </Section>
      )}

      <Section module="announcements" title="Annonces" link="/portal/announcements" linkLabel="Proposer une annonce">
        {shown.length === 0 ? (
          <EmptyCard>Aucune annonce en ce moment.</EmptyCard>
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

      <Section module="calendar" title="Prochains événements" link="/portal/events" linkLabel="Tous les événements">
        {events.length === 0 ? (
          <EmptyCard>Aucun événement à venir.</EmptyCard>
        ) : (
          <Card>
            <ul className="divide-y divide-line">
              {events.map((e) => (
                <li key={e.id} className="flex gap-4 px-4 py-3">
                  <DateTile date={e.start} />
                  <div className="min-w-0 flex-1 self-center">
                    <div className="font-semibold">{e.title}</div>
                    <div className="text-sm text-ink-soft">
                      De {formatTime(e.start)} à {formatTime(addMinutes(e.start, e.durationMin))}
                    </div>
                    {e.location && <div className="text-sm text-ink-soft">{e.location}</div>}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Section>

      <Section module="groups" title="Mes groupes" link="/portal/groups" linkLabel="Voir mes groupes">
        {myGroups.length === 0 ? (
          <EmptyCard>Vous ne faites partie d’aucun groupe.</EmptyCard>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {myGroups.slice(0, 4).map((g) => (
              <LinkCard key={g.id} to={`/portal/groups/${g.id}`} title={g.name}>
                {g.schedule}
              </LinkCard>
            ))}
          </div>
        )}
      </Section>

      <div className="space-y-3">
        <LinkCard to="/portal/requests" title="Faire une demande" heading>
          Contacter un département, suivre mes demandes et lire les réponses.
        </LinkCard>
        {donationUrl && (
          <AccentZone color={colorOf('giving')}>
            <LinkCard to="/portal/give" title="Soutenir la communauté" heading>
              Faire un don en quelques secondes.
            </LinkCard>
          </AccentZone>
        )}
        <MyDataCard />
      </div>
    </div>
  )
}

/** A part of the page, in the colour of the category it comes from. */
function Section({ module, title, link, linkLabel, children }: { module: ModuleId; title: string; link?: string; linkLabel?: string; children: ReactNode }) {
  const Icon = moduleById(module).icon
  return (
    <AccentZone color={colorOf(module)}>
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4">
          <h2 className="flex items-center gap-2.5 text-lg font-bold">
            <span aria-hidden className="grid size-8 place-items-center rounded-xl accent-fill text-white shadow-clay-color">
              <Icon className="size-4.5" />
            </span>
            {title}
          </h2>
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
