import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { colorOf, moduleById, type ModuleId } from '../app/modules'
import { SabbathCard } from '../components/SabbathCard'
import { AccentZone } from '../components/ui/AccentZone'
import { EmptyCard } from '../components/ui/Card'
import { LinkCard } from '../components/ui/LinkCard'
import { accentStyle } from '../lib/accent'
import { plural } from '../lib/format'
import { useAppStore } from '../store/useAppStore'
import { AgendaItemCard } from './AgendaItemCard'
import { newsItems } from './news'
import { NewsCard } from './NewsCard'
import { MessagesLink } from './messages/MessagesLink'
import { MyDataCard } from './MyDataCard'
import { OpenForms } from './OpenForms'
import { ScheduleCard } from './ScheduleCard'
import { useMyAgenda } from './useMyAgenda'
import { useOpenForms } from './useOpenForms'

export function PortalHome() {
  const me = useAppStore((s) => s.people.find((p) => p.id === s.currentUserId))
  const groups = useAppStore((s) => s.groups)
  const openForms = useOpenForms()
  const donationUrl = useAppStore((s) => s.organization.donationUrl)
  const { items, toAnswer: pending } = useMyAgenda()
  const events = useAppStore((s) => s.events)
  const announcements = useAppStore((s) => s.announcements)
  const news = newsItems(announcements, events, useAppStore((s) => s.timeZone))

  const myGroups = groups.filter((g) => me && g.memberIds.includes(me.id))
  const [next] = items

  return (
    <div className="space-y-9">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Bonjour {me?.firstName}</h1>
        {/* Said again after each answer: the card just answered leaves the first list. */}
        <p className="mt-1 text-ink-soft" aria-live="polite">
          {pending.length > 0 ? `${plural(pending.length, 'service attend', 'services attendent')} votre réponse.` : items.length > 0 && `${plural(items.length, 'rendez-vous prévu', 'rendez-vous prévus')} dans votre agenda.`}
        </p>
      </div>

      {pending.length > 0 && (
        <Section module="services" title="À vous de répondre" link={pending.length > 2 ? '/portal/agenda' : undefined} linkLabel={`Voir les ${pending.length} demandes`}>
          <div className="space-y-3">
            {pending.slice(0, 2).map((x) => (
              <ScheduleCard key={x.assignment.id} item={x} />
            ))}
          </div>
        </Section>
      )}

      <NewsCard {...news} />

      {(next || pending.length === 0) && (
        <Section module="calendar" title="Mon prochain rendez-vous" link="/portal/agenda" linkLabel="Tout mon agenda">
          {next ? <AgendaItemCard key={next.id} item={next} /> : <EmptyCard>Rien de prévu pour le moment.</EmptyCard>}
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
        <MessagesLink />
        <AccentZone color={colorOf('people')}>
          <LinkCard to="/portal/directory" title="Annuaire des membres" heading>
            Retrouver quelqu’un, et choisir si vous y figurez.
          </LinkCard>
        </AccentZone>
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
